"""Single source of truth for DiskMap version and free GitHub Releases endpoint."""

APP_NAME = "DiskMap"
APP_VERSION = "1.0.2"

GITHUB_OWNER = "codewithakbar"
GITHUB_REPO = "diskmap-releases"

# CDN-served manifest (zero GitHub API rate-limit!)
LATEST_MANIFEST_URL = (
    f"https://github.com/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest/download/latest.json"
)
# Fallback GitHub Releases API
RELEASES_API_URL = (
    f"https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest"
)
RELEASES_PAGE_URL = f"https://github.com/{GITHUB_OWNER}/{GITHUB_REPO}/releases/latest"
