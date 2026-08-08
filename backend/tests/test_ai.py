import os

import pytest

from app.ai import OPENROUTER_MODEL, get_client

requires_api_key = pytest.mark.skipif(
    not os.environ.get("OPENROUTER_API_KEY"), reason="requires OPENROUTER_API_KEY"
)


@requires_api_key
def test_openrouter_connectivity_returns_a_coherent_answer():
    client = get_client()
    response = client.chat.completions.create(
        model=OPENROUTER_MODEL,
        messages=[
            {"role": "user", "content": "What is 2+2? Answer with just the number, nothing else."}
        ],
    )
    assert "4" in response.choices[0].message.content
