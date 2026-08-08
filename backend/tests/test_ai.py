import os

import pytest

from app.ai import ask

requires_api_key = pytest.mark.skipif(
    not os.environ.get("OPENROUTER_API_KEY"), reason="requires OPENROUTER_API_KEY"
)


@requires_api_key
def test_ask_returns_a_coherent_answer():
    response = ask("What is 2+2? Answer with just the number, nothing else.")
    assert "4" in response
