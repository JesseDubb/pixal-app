// Every Add file chooser offers the same media types. Compatibility is explained
// in the conversation before an unsupported file reaches an image/audio loader.
export const REFERENCE_FILE_ACCEPT = "image/*,video/*,audio/*,.wav,.mp3,.ogg,.flac,.m4a,.webm,.mp4,.mov,.mkv";
export function referenceMedia(file) {
  const ext = (file?.name || "").split(".").pop().toLowerCase();
  if (/^(png|jpe?g|webp|avif|gif|bmp|tiff?|heic|heif|svg)$/.test(ext)) return "image";
  if (/^(wav|mp3|ogg|flac|m4a|aac|aiff?|opus)$/.test(ext)) return "sound";
  // WebM may contain audio only; use its MIME type before the container suffix.
  if (file?.type?.startsWith("audio/")) return "sound";
  if (file?.type?.startsWith("video/") || /^(mp4|mov|mkv|webm|m4v|avi|wmv)$/.test(ext)) return "video";
  if (file?.type?.startsWith("image/")) return "image";
  return "file";
}
export function referenceFileProblem(file, { media, model, audioMode }) {
  const kind = referenceMedia(file), name = file?.name || "This file";
  if (media === "sound") {
    if (!audioMode?.startsWith("voice_")) return `${model || "This sound model"} creates sound from your prompt and does not support reference files. Choose a voice model to use a voice recording.`;
    if (kind !== "sound") return `${name} is ${kind === "image" ? "an image" : kind === "video" ? "a video" : "not an audio recording"}. ${model || "This voice model"} needs a sound file as its reference.`;
    if (!/\.(wav|mp3|flac|ogg|m4a|webm)$/i.test(name)) return `${model || "This voice model"} accepts WAV, MP3, FLAC, OGG, M4A or audio WebM. Please choose one of those formats.`;
    return "";
  }
  if (kind !== "image") return `${name} is ${kind === "sound" ? "a sound file" : kind === "video" ? "a video" : "not an image"}. ${model || "The selected model"} uses an image reference${media === "video" ? " to start the video" : ""}. Choose an image or switch models in the model chooser.`;
  return "";
}
