# Security policy

CloudHand can interact with websites and may eventually control a full virtual desktop. Treat it as a high-privilege automation system.

## Current limitations

- The URL validator blocks common local and private IPv4 ranges, localhost names, and selected IPv6 local prefixes.
- This is not a complete network isolation boundary. DNS rebinding, IPv4-mapped IPv6, redirects, proxy behavior, and browser vulnerabilities are not fully addressed yet.
- The prototype is intended for a single trusted user in a private Codespace. Do not deploy it as a public multi-user service.
- Browser actions can submit forms or change remote account state. Review actions carefully.
- The server does not provide a general-purpose shell command tool.

## Required deployment precautions

- Keep forwarded Codespaces ports private.
- Never expose VNC without authentication.
- Never commit `.env`, browser profiles, cookies, access tokens, or credentials.
- Use a separate browser profile for CloudHand.
- Do not store payment credentials or sensitive personal data in the prototype.
- Stop the Codespace when it is not in use.

## Reporting

Do not publish exploitable security details in a public issue. Contact the repository owner privately through GitHub's security advisory feature.
