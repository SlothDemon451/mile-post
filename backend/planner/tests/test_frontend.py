from django.test import Client, override_settings


def _site(tmp_path):
    (tmp_path / "index.html").write_text("<!doctype html><title>Milepost</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-Df8dchqn.js").write_text("console.log(1)")
    return tmp_path


def test_serves_the_built_frontend_at_the_root(tmp_path):
    with override_settings(WHITENOISE_ROOT=_site(tmp_path)):
        page = Client().get("/")

    assert page.status_code == 200
    assert b"Milepost" in b"".join(page.streaming_content)
    assert "immutable" not in page["Cache-Control"]


def test_hashed_assets_are_cached_for_good(tmp_path):
    with override_settings(WHITENOISE_ROOT=_site(tmp_path)):
        asset = Client().get("/assets/index-Df8dchqn.js")

    assert asset.status_code == 200
    assert "immutable" in asset["Cache-Control"]


def test_api_still_answers_with_the_frontend_mounted(tmp_path):
    with override_settings(WHITENOISE_ROOT=_site(tmp_path)):
        response = Client().get("/api/health")

    assert response.json() == {"status": "ok"}
