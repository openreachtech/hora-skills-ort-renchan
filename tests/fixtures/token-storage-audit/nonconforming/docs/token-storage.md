# Token storage

Decided by the product owner on 2026-12-01.

- The refresh token is stored only as its digest, in `member_refresh_tokens.token_hash`.
- The access token is stored as issued, in `member_access_tokens.access_token`, because it is the lookup key. This holds while each of these stays true:
  - its lifetime is fixed in code at 15 minutes;
  - the lookup that resolves the member refuses a token at or past its `expired_at`;
  - revoking a series deletes every access token of that series.
