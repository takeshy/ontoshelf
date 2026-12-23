# Your own meeting server

[LiveKit](https://livekit.io) for the meetings, with a recorder that saves sound only. It can stay on all the time on a computer at home. LiveKit runs directly on that computer. The recorder, Redis and Caddy (certificates) run in Docker.

## Set up

1. Point a domain name at your home's public address, and put it in `.env` as `LIVEKIT_DOMAIN`. `npx ontoshelf livekit` already wrote a new key there.
2. On the router, forward these ports to the computer, and allow them in its firewall.

   | Port | Used for |
   | --- | --- |
   | TCP 80 and 443 | Certificate and connection |
   | TCP 7881 | Sound and video where UDP is blocked |
   | UDP 7882–7885 | Sound and video |

   On Linux with ufw, the containers must also reach LiveKit on the computer: `sudo ufw allow from 172.16.0.0/12 to any port 7880 proto tcp`. Without this, nothing is recorded.

3. Install Docker and LiveKit (`brew install livekit` on a Mac, or a [release](https://github.com/livekit/livekit/releases) on Linux).
4. Run `bash start.sh`. `https://<your domain>/` answers `OK`. Some routers cannot reach their own public address from inside, so try it from a phone network too.
5. In the `.env` of your study group's site, set `LIVEKIT_URL=wss://<your domain>` and the same `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.

## Where recordings go

- **The site runs on the same computer:** set `RECORDINGS_DIR=livekit` in the site's `.env`. Recordings are saved in `livekit/recordings/`, and the site deletes them after 30 days (`RECORDING_DAYS`).
- **The site runs elsewhere:** use a Cloud Storage bucket. Put its name in `RECORDING_BUCKET` in both `.env` files, and the key of an account that may only add files in `keys/recorder.json`. Give the bucket a rule that deletes old files.

## Good to know

- `start.sh` keeps a Mac awake while it runs and is on power. Run it again after a restart, or on Linux let systemd do it (below).
- When the server does not answer, people see "getting ready" and the page tries again every 10 seconds. The organizer gets a notice.
- People on networks that allow only TCP 443 cannot join. LiveKit's TURN server solves that, and is not set up here.

## Use a certificate you already have

If certbot keeps a certificate for the domain on this computer, set `CERTBOT_DIR=/etc/letsencrypt` in `.env`. Caddy then uses it, and TCP 80 is not needed. The user who runs `start.sh` must be able to read that folder's `live`.

Caddy reads the certificate when it starts, so restart it after each renewal. Save this as `/etc/letsencrypt/renewal-hooks/deploy/livekit.sh` and make it executable. The container is named after this folder.

```sh
#!/bin/sh
docker restart livekit-caddy-1
```

## Keep it running on Linux

1. Put `livekit-server` in `/usr/local/bin`, and add your user to the group `docker`.
2. Change the user and the paths in `livekit.service`, and copy it to `/etc/systemd/system/`.
3. Run `sudo systemctl enable --now livekit`. `journalctl -u livekit` shows its log.
