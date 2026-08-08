from app.chat import CardAction, ChatResponse


class FakeCompletionMessage:
    def __init__(self, parsed):
        self.parsed = parsed


class FakeChoice:
    def __init__(self, parsed):
        self.message = FakeCompletionMessage(parsed)


class FakeCompletion:
    def __init__(self, parsed):
        self.choices = [FakeChoice(parsed)]


class FakeCompletions:
    def __init__(self, parsed_response):
        self._parsed_response = parsed_response
        self.received_messages = None

    def parse(self, model, messages, response_format):
        self.received_messages = messages
        return FakeCompletion(self._parsed_response)


class FakeChat:
    def __init__(self, completions):
        self.completions = completions


class FakeClient:
    def __init__(self, parsed_response):
        self.completions = FakeCompletions(parsed_response)
        self.chat = FakeChat(self.completions)


def test_chat_applies_board_update(client, monkeypatch):
    board = client.get("/api/board").json()
    column_id = int(board["columns"][0]["id"])

    parsed = ChatResponse(
        reply="Added a card for you.",
        actions=[
            CardAction(type="create_card", column_id=column_id, title="From AI", description="")
        ],
    )
    monkeypatch.setattr("app.chat.get_client", lambda: FakeClient(parsed))

    response = client.post("/api/chat", json={"message": "add a card"})
    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "Added a card for you."

    new_card_ids = body["board"]["columns"][0]["cardIds"]
    assert len(new_card_ids) == 1
    assert body["board"]["cards"][new_card_ids[0]]["title"] == "From AI"


def test_chat_includes_history_in_next_call(client, monkeypatch):
    fake_clients = []

    def make_client():
        fc = FakeClient(ChatResponse(reply="ok", actions=[]))
        fake_clients.append(fc)
        return fc

    monkeypatch.setattr("app.chat.get_client", make_client)

    client.post("/api/chat", json={"message": "hello"})
    client.post("/api/chat", json={"message": "again"})

    assert len(fake_clients) == 2
    second_call_messages = fake_clients[1].completions.received_messages
    contents = [m["content"] for m in second_call_messages]
    assert "hello" in contents
    assert "ok" in contents
    assert "again" in contents


def test_chat_skips_action_referencing_missing_card(client, monkeypatch):
    before = client.get("/api/board").json()

    parsed = ChatResponse(
        reply="I tried something invalid.",
        actions=[CardAction(type="update_card", card_id=999999, title="Nope")],
    )
    monkeypatch.setattr("app.chat.get_client", lambda: FakeClient(parsed))

    response = client.post("/api/chat", json={"message": "do something weird"})
    assert response.status_code == 200
    assert response.json()["board"] == before


def test_chat_skips_action_missing_required_fields(client, monkeypatch):
    before = client.get("/api/board").json()

    parsed = ChatResponse(reply="oops", actions=[CardAction(type="create_card", column_id=None)])
    monkeypatch.setattr("app.chat.get_client", lambda: FakeClient(parsed))

    response = client.post("/api/chat", json={"message": "x"})
    assert response.json()["board"] == before


def test_chat_with_no_actions_leaves_board_unchanged(client, monkeypatch):
    before = client.get("/api/board").json()

    parsed = ChatResponse(reply="Just chatting.", actions=[])
    monkeypatch.setattr("app.chat.get_client", lambda: FakeClient(parsed))

    response = client.post("/api/chat", json={"message": "hi"})
    body = response.json()
    assert body["board"] == before
    assert body["reply"] == "Just chatting."


def test_chat_requires_auth():
    from fastapi.testclient import TestClient

    from app.main import app

    response = TestClient(app).post("/api/chat", json={"message": "hi"})
    assert response.status_code == 401
