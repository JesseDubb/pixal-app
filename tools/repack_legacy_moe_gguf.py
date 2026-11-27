"""Losslessly pack old llama MoE expert tensors for current llama.cpp.

Run with the brain runtime's Python (requires gguf and numpy). The source is
read-only. Quantized blocks are copied as bytes, never de/requantized. Expert
order matches llama.cpp's conversion/llama.py: stack expert 0..N on axis 0.
Every output tensor and all metadata are verified before publishing the file.
"""
import argparse
import hashlib
import re
from pathlib import Path

import numpy as np
from gguf import GGUFReader, GGUFWriter, GGUFEndian

EXPERT = re.compile(r"^(blk\.\d+\.ffn_(?:up|down|gate))\.(\d+)\.weight$")


def plan(reader):
    if reader.fields['general.architecture'].contents() != 'llama':
        raise ValueError('Only the legacy llama MoE layout is supported')
    if reader.endianess != GGUFEndian.LITTLE:
        raise ValueError('Only little-endian GGUF is supported')
    count = reader.fields['llama.expert_count'].contents()
    blocks = reader.fields['llama.block_count'].contents()
    names = {t.name for t in reader.tensors}
    if len(names) != len(reader.tensors) or count < 2:
        raise ValueError('Invalid tensor names or expert count')
    groups = {}
    for tensor in reader.tensors:
        match = EXPERT.fullmatch(tensor.name)
        if match:
            dest = match[1] + '_exps.weight'
            groups.setdefault(dest, {})[int(match[2])] = tensor
    expected = {f'blk.{b}.ffn_{kind}_exps.weight'
                for b in range(blocks) for kind in ('up', 'down', 'gate')}
    if set(groups) != expected:
        raise ValueError('Expected complete legacy up/down/gate experts in every block')
    result = {}
    for dest, tensors in groups.items():
        if dest in names or set(tensors) != set(range(count)):
            raise ValueError(f'Missing, duplicate or already packed experts: {dest}')
        ordered = [tensors[i] for i in range(count)]
        first = ordered[0]
        if len(first.shape) != 2 or any(
            t.tensor_type != first.tensor_type or not np.array_equal(t.shape, first.shape)
            or t.data.shape != first.data.shape for t in ordered
        ):
            raise ValueError(f'Expert shapes or quant types differ: {dest}')
        result[dest] = ordered
    return result


def digest(data):
    return hashlib.sha256(memoryview(data).cast('B')).hexdigest()


def verify(source, output):
    old, new = GGUFReader(source), GGUFReader(output)
    groups = plan(old)
    old_fields = {k: (f.types, f.contents()) for k, f in old.fields.items()
                  if not k.startswith('GGUF.')}
    new_fields = {k: (f.types, f.contents()) for k, f in new.fields.items()
                  if not k.startswith('GGUF.')}
    if old_fields != new_fields:
        raise ValueError('Metadata changed during repack')
    remaining = {t.name: t for t in new.tensors}
    if len(remaining) != len(new.tensors):
        raise ValueError('Duplicate output tensor')
    for tensor in old.tensors:
        if EXPERT.fullmatch(tensor.name):
            continue
        copied = remaining.pop(tensor.name)
        if (tensor.tensor_type != copied.tensor_type
                or not np.array_equal(tensor.shape, copied.shape)
                or digest(tensor.data) != digest(copied.data)):
            raise ValueError(f'Tensor changed: {tensor.name}')
    for dest, tensors in groups.items():
        packed = remaining.pop(dest)
        if (packed.tensor_type != tensors[0].tensor_type or
                list(packed.shape) != [*tensors[0].shape, len(tensors)]):
            raise ValueError(f'Packed shape or quant changed: {dest}')
        for i, tensor in enumerate(tensors):
            if digest(tensor.data) != digest(packed.data[i]):
                raise ValueError(f'Expert bytes changed: {tensor.name}')
    if remaining:
        raise ValueError(f'Unexpected output tensors: {list(remaining)}')
    return {'source_tensors': len(old.tensors), 'output_tensors': len(new.tensors),
            'packed_groups': len(groups), 'all_tensor_bytes_verified': True}


def repack(source, output):
    source, output = Path(source).resolve(strict=True), Path(output).resolve()
    partial = output.with_name(output.name + '.part')
    if source == output or output.exists() or partial.exists():
        raise FileExistsError('Choose a new output path; files are never overwritten')
    reader = GGUFReader(source)
    groups = plan(reader)  # Validate the entire source before creating anything.
    writer = GGUFWriter(partial, 'llama', use_temp_file=True)
    try:
        for key, field in reader.fields.items():
            if key.startswith('GGUF.') or key == 'general.architecture':
                continue
            writer.add_key_value(key, field.contents(), field.types[0],
                                 sub_type=field.types[1] if len(field.types) > 1 else None)
        alignment = reader.fields.get('general.alignment')
        if alignment:
            writer.data_alignment = alignment.contents()
        done = set()
        for tensor in reader.tensors:
            match = EXPERT.fullmatch(tensor.name)
            if match:
                dest = match[1] + '_exps.weight'
                if dest in done:
                    continue
                data = np.stack([t.data for t in groups[dest]], axis=0)
                writer.add_tensor(dest, data, raw_dtype=tensor.tensor_type)
                del data
                done.add(dest)
            else:
                writer.add_tensor(tensor.name, tensor.data, raw_dtype=tensor.tensor_type)
        writer.write_header_to_file()
        writer.write_kv_data_to_file()
        writer.write_tensors_to_file()
    finally:
        writer.close()
        if writer.temp_file is not None:
            writer.temp_file.close()
    report = verify(source, partial)
    partial.rename(output)
    return report


if __name__ == '__main__':
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    print(json.dumps(repack(args.source, args.output)), flush=True)
