"""Android test access must not reveal, mint or require the desktop owner token."""

from app.core import mobile_access


def test_mobile_code_and_session_expire(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(mobile_access, "monotonic", lambda: now[0])
    access = mobile_access.MobileAccess()
    expired = access.create_code()
    now[0] += mobile_access.CODE_SECONDS
    assert access.exchange(expired) is None
    redeemed = access.create_code()
    token = access.exchange(redeemed)
    assert token and access.accepts(f"Bearer {token}")
    assert access.exchange(redeemed) is None
    now[0] += mobile_access.SESSION_SECONDS
    assert not access.accepts(f"Bearer {token}")


def test_android_exchange_and_revocation_through_runtime(owner_runtime):
    make_client, _ = owner_runtime
    access = mobile_access.mobile_access
    access.revoke()
    anonymous = {"Authorization": ""}
    android = {**anonymous, "Origin": mobile_access.MOBILE_ORIGIN}
    try:
        with make_client() as client:
            assert client.post("/api/mobile-access/code", headers=anonymous).status_code == 401
            code = client.post("/api/mobile-access/code").json()["code"]
            assert client.post("/auth/mobile/exchange", headers=anonymous, json={"code": code}).status_code == 403
            exchange = client.post("/auth/mobile/exchange", headers=android, json={"code": code})
            assert exchange.status_code == 200
            assert exchange.headers["cache-control"] == "no-store"
            assert exchange.json()["expires_in"] == mobile_access.SESSION_SECONDS
            assert client.post("/auth/mobile/exchange", headers=android, json={"code": code}).status_code == 401
            session = {"Authorization": f"Bearer {exchange.json()['access_token']}"}
            assert client.get("/api/agents", headers=session).status_code == 200
            assert client.post("/api/mobile-access/code", headers=session).status_code == 403
            assert client.delete("/api/mobile-access", headers=session).status_code == 403
            assert client.delete("/api/mobile-access").status_code == 200
            assert client.get("/api/agents", headers=session).status_code == 401
            assert client.get("/api/agents").status_code == 200
    finally:
        access.revoke()
