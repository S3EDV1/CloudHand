# Security policy

MouseClick can interact with websites and control a virtual desktop. Treat it as a high-privilege automation system.

## Current limitations

- The URL policy rejects common non-public IPv4 and IPv6 literals, local hostnames, and embedded URL credentials.
- Browser requests are intercepted so redirects and subresource requests are checked by the same URL policy.
- This is defense in depth, not a complete network isolation boundary. Hostnames that resolve to private IP addresses, DNS rebinding, proxy behavior, browser vulnerabilities, and container-level egress are not fully addressed yet.
- The current prototype is intended for one trusted user in a private Codespace. Do not deploy it as a public multi-user service.
- Browser actions can submit forms or change remote account state. Review actions carefully.
- The server does not provide a general-purpose shell command tool.

## Required deployment precautions

- Keep forwarded Codespaces ports private.
- Never expose VNC without authentication.
- Never commit `.env`, browser profiles, cookies, access tokens, or credentials.
- Use a separate browser profile for MouseClick.
- Do not store payment credentials or sensitive personal data in the prototype.
- Stop the Codespace when it is not in use.

## Reporting

Do not publish exploitable security details in a public issue. Contact the repository owner privately through GitHub's security advisory feature.
