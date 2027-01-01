"""Oturum yanıtının hem Windows hem Mac yardımcısında doğrulanması."""
import importlib.util
from pathlib import Path
from unittest.mock import Mock

import pytest

from unitakip.config import PlatformConfig
from unitakip.session import browser

CLOUD = Path(__file__).resolve().parents[1] / "cloud" / "cloudflare"
spec = importlib.util.spec_from_file_location("windows_ubys_login", CLOUD / "ui/src/windows/unitakip-ubys.py")
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


def ubys_config() -> PlatformConfig:
    return PlatformConfig(type="webpages", display_name="ÜBYS", base_url=f"{browser.UBYS_ORIGIN}/", logged_out_markers=['id="loginForm"'])


@pytest.mark.parametrize("body, expected", [('0', True), ('"21"', True), ('{"error":"expired"}', False),
                                            ('false', False), ('-1', False), ('null', False), ('', False)])
def test_both_helpers_require_a_valid_ubys_count(body, expected):
    context = Mock()
    context.request.get.return_value = Mock(status=200, headers={"content-type": "application/json"}, text=lambda: body)
    assert browser._check_session(context, ubys_config()) is expected
    assert helper.signed_in(context) is expected
