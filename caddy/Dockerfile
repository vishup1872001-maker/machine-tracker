# Caddy with the Cloudflare DNS module, so it can get a real Let's Encrypt certificate
# for a LAN-only address via the DNS challenge (no ports opened to the internet).
FROM caddy:2-builder AS builder
RUN xcaddy build --with github.com/caddy-dns/cloudflare

FROM caddy:2
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
