import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.auth import AuthError, Verifier

URL = "https://contoh.supabase.co"
KEY = ec.generate_private_key(ec.SECP256R1())


class FakeJwks:
    def get_signing_key_from_jwt(self, token):
        return SimpleNamespace(key=KEY.public_key())


def token(**overrides):
    claims = {"sub": "user-1", "email": "Admin@Contoh.com", "aud": "authenticated",
              "iss": f"{URL}/auth/v1", "exp": int(time.time()) + 300, **overrides}
    return jwt.encode(claims, KEY, algorithm="ES256", headers={"kid": "k1"})


@pytest.fixture
def verifier():
    return Verifier(URL, {"admin@contoh.com", " "}, jwk_client=FakeJwks())


def test_valid_admin_case_insensitive(verifier):
    user = verifier.verify(token())
    assert (user.id, user.is_admin) == ("user-1", True)


def test_non_admin(verifier):
    assert not verifier.verify(token(email="mhs@contoh.com")).is_admin


@pytest.mark.parametrize("bad", [
    {"aud": "anon"}, {"iss": "https://lain.supabase.co/auth/v1"}, {"exp": int(time.time()) - 10},
])
def test_rejected_claims(verifier, bad):
    with pytest.raises(AuthError):
        verifier.verify(token(**bad))


def test_wrong_key_and_hs256_rejected(verifier):
    other = ec.generate_private_key(ec.SECP256R1())
    forged = jwt.encode({"sub": "x", "aud": "authenticated", "iss": f"{URL}/auth/v1",
                         "exp": int(time.time()) + 60}, other, algorithm="ES256")
    with pytest.raises(AuthError):
        verifier.verify(forged)
    with pytest.raises(AuthError):
        verifier.verify(jwt.encode({"sub": "x"}, "rahasia", algorithm="HS256"))
