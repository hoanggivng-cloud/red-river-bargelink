"""Public-source refresh admission; no network activity on import."""
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser


def guarded_get(url, *, headers=None, timeout=30, allow_redirects=True, **kwargs):
    """Fail closed on robots errors; validate every redirect host before fetching it."""
    import requests

    headers = headers or {}
    agent = headers.get("User-Agent", "RedRiverBargeLink-source-refresh")
    current = url
    for _ in range(6):
        parsed = urlsplit(current)
        host = (parsed.hostname or "").lower()
        if parsed.scheme not in ("http", "https") or not host or parsed.username or parsed.password:
            raise ValueError("Only public HTTP(S) evidence URLs without credentials are supported")
        if host == "bacninh.gov.vn" or host.endswith(".bacninh.gov.vn"):
            raise PermissionError("bacninh.gov.vn is manual-only; no request was sent")
        if parsed.path != "/robots.txt":
            robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
            robots = requests.get(robots_url, headers=headers, timeout=timeout, allow_redirects=False)
            if robots.status_code != 200:
                raise PermissionError(f"Robots not verified ({robots.status_code}); source not fetched")
            parser = RobotFileParser(robots_url)
            parser.parse(robots.text.splitlines())
            if not parser.can_fetch(agent, current):
                raise PermissionError("robots.txt disallows this evidence URL")
        response = requests.get(current, headers=headers, timeout=timeout, allow_redirects=False, **kwargs)
        if not allow_redirects or not response.is_redirect:
            return response
        location = response.headers.get("Location")
        if not location:
            raise ValueError("Redirect without Location")
        current = urljoin(current, location)
    raise ValueError("Evidence redirect limit exceeded")
