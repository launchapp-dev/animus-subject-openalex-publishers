# animus-subject-openalex-publishers

OpenAlex publishers subject backend plugin for Animus.

This plugin uses the public OpenAlex Publishers API to expose scholarly publishing organizations as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-openalex-publishers
```

Optional environment:

- `OPENALEX_PUBLISHER_SEARCH`: publisher search query, default `Springer Nature`
- `OPENALEX_API_URL`: API base URL, default `https://api.openalex.org`
- `OPENALEX_PUBLISHER_FILTER`: optional OpenAlex publishers filter expression
- `OPENALEX_PUBLISHER_SORT`: optional OpenAlex publishers sort expression
- `OPENALEX_PUBLISHER_LOCAL_QUERY`: local post-fetch text filter
- `OPENALEX_PUBLISHER_LIMIT`: max publishers from 1 to 100, default `25`
- `OPENALEX_MAILTO`: optional contact email sent to the OpenAlex polite pool

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
