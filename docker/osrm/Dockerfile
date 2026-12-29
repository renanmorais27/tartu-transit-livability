# syntax=docker/dockerfile:1

# OSRM image with curl added so the same image can prepare graphs and run
# health checks.
FROM ghcr.io/project-osrm/osrm-backend:latest

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

COPY scripts/osrm-prepare.sh /usr/local/bin/osrm-prepare.sh
RUN chmod +x /usr/local/bin/osrm-prepare.sh

CMD ["/usr/local/bin/osrm-prepare.sh"]
