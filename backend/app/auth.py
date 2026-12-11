"""Verifikasi JWT Supabase secara lokal (JWKS di-cache), tanpa memanggil Supabase per request."""

from dataclasses import dataclass

import jwt


class AuthError(Exception):
    pass


@dataclass(frozen=True)
class User:
    id: str
    email: str
    is_admin: bool


class Verifier:
    def __init__(self, supabase_url: str, admin_emails: set[str], jwk_client=None):
        base = supabase_url.rstrip("/")
        self.issuer = f"{base}/auth/v1"
        self.admin_emails = {e.strip().lower() for e in admin_emails if e.strip()}
        # PyJWKClient mengambil ulang JWKS bila kid tidak dikenal (rotasi kunci).
        self.jwk_client = jwk_client or jwt.PyJWKClient(f"{self.issuer}/.well-known/jwks.json",
                                                        cache_keys=True, lifespan=3600)

    def verify(self, token: str) -> User:
        try:
            key = self.jwk_client.get_signing_key_from_jwt(token)
            claims = jwt.decode(token, key.key, algorithms=["ES256", "RS256"], audience="authenticated",
                                issuer=self.issuer, options={"require": ["exp", "sub"]})
        except jwt.PyJWTError as e:
            raise AuthError(str(e)) from e
        email = (claims.get("email") or "").lower()
        return User(id=claims["sub"], email=email, is_admin=email in self.admin_emails)
