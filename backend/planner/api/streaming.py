import json
import zlib
from collections.abc import Iterable

from django.http import StreamingHttpResponse
from django.utils.cache import patch_vary_headers


def ndjson_lines(messages: Iterable[dict], gzip: bool = False):
    """One JSON line per message. GZipMiddleware would hold small lines back until the end,
    so compress here and flush after each one."""
    deflate = zlib.compressobj(wbits=31) if gzip else None
    for message in messages:
        line = (json.dumps(message, separators=(",", ":")) + "\n").encode()
        if deflate:
            yield deflate.compress(line) + deflate.flush(zlib.Z_SYNC_FLUSH)
        else:
            yield line
    if deflate:
        yield deflate.flush()


def ndjson_response(request, messages: Iterable[dict]) -> StreamingHttpResponse:
    gzip = "gzip" in request.headers.get("Accept-Encoding", "")
    response = StreamingHttpResponse(
        ndjson_lines(messages, gzip), content_type="application/x-ndjson"
    )
    if gzip:
        response["Content-Encoding"] = "gzip"
    patch_vary_headers(response, ("Accept-Encoding",))
    response["X-Accel-Buffering"] = "no"
    response["Cache-Control"] = "no-store"
    return response
