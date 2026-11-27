"""Browser-origin checks for local and reverse-proxied studio access."""
import ipaddress
from urllib.parse import urlsplit


def loopback_peer(request):
    peer = request.transport.get_extra_info("peername") if request.transport else None
    try:
        return bool(peer) and ipaddress.ip_address(peer[0]).is_loopback
    except (ValueError, TypeError, IndexError):
        return False


def request_scheme(request):
    scheme = request.scheme
    # Only a proxy actually connected over loopback may describe the TLS hop.
    forwarded = request.headers.get("X-Forwarded-Proto", "")
    if loopback_peer(request) and forwarded in {"http", "https"}:
        scheme = forwarded
    return scheme


def origin_tuple(value):
    try:
        parsed = urlsplit(value)
        if (parsed.scheme not in {"http", "https"} or not parsed.hostname
                or parsed.username is not None or parsed.password is not None
                or parsed.path or parsed.query or parsed.fragment):
            return None
        return parsed.scheme, parsed.hostname.lower(), parsed.port or (443 if parsed.scheme == "https" else 80)
    except (ValueError, TypeError):
        return None


def same_origin(request):
    expected = origin_tuple(f"{request_scheme(request)}://{request.host}")
    if not expected:
        return False
    origin = request.headers.get("Origin")
    if origin is not None and origin_tuple(origin) != expected:
        return False
    # Modern browsers supply this even for simple requests without Origin.
    # Non-browser API clients without these headers still use the access key.
    return request.headers.get("Sec-Fetch-Site") not in {"cross-site", "same-site"}


def local_origin(request):
    origin = origin_tuple(f"{request.scheme}://{request.host}")
    return bool(origin and origin[1] in {"localhost", "127.0.0.1", "::1"} and same_origin(request))
