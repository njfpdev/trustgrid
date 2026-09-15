FROM python:3.11-slim

WORKDIR /app

# System deps kept minimal - this is a pure HTTP client service, no DB
# driver, no native build tooling required.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8090

# Binds 0.0.0.0 inside the container (required for Docker's port mapping to
# reach it at all) - the "localhost only by default" guard from the build
# spec is enforced one layer up, in infra/docker-compose.yml, which
# publishes this port bound to 127.0.0.1 on the host rather than 0.0.0.0, so
# it is not reachable from the LAN unless that mapping is deliberately
# changed. Set SIMULATOR_CONTROL_SECRET before ever widening that exposure.
CMD ["uvicorn", "control_api:app", "--host", "0.0.0.0", "--port", "8090"]
