# Deploying wravel-web to a server

Server setup only. To run the site locally, see the [main README](../README.md).

- [First time](#first-time): [clone and build](#1-clone-and-build), [store URLs](#2-store-urls), [nginx site](#3-nginx-site-http), [HTTPS](#4-https)
- [Deploying a new version](#deploying-a-new-version) (and rolling back)
- [Automatic deploys](#automatic-deploys): GitHub Actions runs `deploy.sh` on every push to `main`
- [Changing the nginx site](#changing-the-nginx-site)
- [Troubleshooting](#troubleshooting): nginx 403/404/500s after a deploy
- [API access (CORS)](#api-access-cors): what wravel-server needs before the site calls it

Files: [`deploy.sh`](deploy.sh) · [`nginx.conf`](nginx.conf) · [`deploy.yml`](../.github/workflows/deploy.yml) · [`Dockerfile`](../Dockerfile) · [`.dockerignore`](../.dockerignore)

The site is static files, and nginx on the host serves them; nothing else runs
for it. Any API calls go straight from the browser to `https://api.wravel.app`,
the same way the iOS and Android apps call it, so wravel-server has to allow the
site's origin via CORS (see [API access (CORS)](#api-access-cors)). The site
normally shares wravel-server's host, so
[wravel-server's README](https://github.com/sunxcollectiv/wravel-server#deploying-to-a-server)
covers the base setup (Docker, nginx, certbot, ufw, swap). The setup is the
same as [wravel-manage](https://github.com/sunxcollectiv/wravel-manage)'s, with
three things left out: there is no API token (the site calls the public
endpoints as an anonymous visitor), no basic-auth login (the site is public),
and no `/api` reverse proxy (the browser talks to the API directly).

| | Where |
|---|---|
| Checkout | `/srv/apps/wravel-web` |
| Live files | `/srv/apps/wravel-web/build/current` (symlink to a release) |
| Store URLs | `/srv/apps/wravel-web/.env.production` (gitignored, optional) |
| nginx site | `/etc/nginx/sites-available/wravel-web`, copied from [`nginx.conf`](nginx.conf) |

## First time

The domain's DNS has to point at the server before certbot can issue a
certificate. Set it once for the commands below:

```bash
DOMAIN=www.example.com
```

### 1. Clone and build

```bash
git clone https://github.com/sunxcollectiv/wravel-web.git /srv/apps/wravel-web
/srv/apps/wravel-web/deploy/deploy.sh   # builds in Docker, publishes build/current
```

### 2. Store URLs

The App Store and Google Play buttons read `VITE_APP_STORE_URL` and
`VITE_PLAY_STORE_URL` at build time. Without them they point at the stores'
home pages, which is fine until the apps are listed. To set them, write
`.env.production` in the checkout (Vite reads it during `npm run build`, and the
[`Dockerfile`](../Dockerfile) lets it into the image) and deploy again:

```bash
cat > /srv/apps/wravel-web/.env.production <<'ENV'
VITE_APP_STORE_URL=https://apps.apple.com/app/...
VITE_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=...
ENV
/srv/apps/wravel-web/deploy/deploy.sh
```

Only public values belong in it: everything `VITE_*` is compiled into the
JavaScript anyone can download. Staging can point at TestFlight or an internal
testing track, which is why the file is per server and gitignored.

### 3. nginx site (HTTP)

Copy [`nginx.conf`](nginx.conf) into place with the domain filled in, enable
it, and reload:

```bash
sudo sed "s/<site-domain>/$DOMAIN/" /srv/apps/wravel-web/deploy/nginx.conf | sudo tee /etc/nginx/sites-available/wravel-web >/dev/null
sudo ln -s /etc/nginx/sites-available/wravel-web /etc/nginx/sites-enabled/wravel-web
sudo nginx -t && sudo systemctl reload nginx
```

`http://$DOMAIN` should now show the site.

### 4. HTTPS

certbot gets the certificate, adds the 443 listener to the site file and
redirects port 80 to it:

```bash
sudo certbot --nginx -d "$DOMAIN" --redirect
```

To serve the bare domain as well, add it to both `server_name` and certbot
(`-d example.com -d www.example.com`). certbot renews by itself
(`systemctl list-timers | grep certbot`). To check a renewal would work:
`sudo certbot renew --dry-run`.

## Deploying a new version

Merging into `main` does this by itself ([Automatic deploys](#automatic-deploys)). By hand:

```bash
/srv/apps/wravel-web/deploy/deploy.sh
```

[`deploy.sh`](deploy.sh) fast-forwards the checkout to its upstream branch (restarting
itself if that changed `deploy.sh`), builds in Docker (`node`
image, so the host needs no Node), writes the files to
`build/releases/<time>-<commit>`, then repoints `build/current` with one atomic
rename. It keeps the last five releases. To roll back, point `current` at an
older one:

```bash
cd /srv/apps/wravel-web/build
ln -sfn releases/<older> current.new && mv -T current.new current
```

nginx needs no reload for either.

A rollback lasts until the next deploy, which publishes `main` again. To keep
an older version live, revert the change on GitHub and merge the revert; it
deploys like any other change.

## Automatic deploys

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs
[`deploy.sh`](deploy.sh) on the server over ssh on every push to `main`, so a
merged pull request is live a few minutes later. It is the same script as
deploying by hand, so the Actions log shows the same output, and a failed build
leaves the live release alone. "Run workflow" in the Actions tab redeploys
without a new commit. Pull requests are linted and built first by
[`ci.yml`](../.github/workflows/ci.yml), so what reaches `main` already builds.
The one-time setup below gives GitHub a key that can do one thing on the
server: run `deploy.sh`.

### 1. Server: checkout on `main`

`deploy.sh` deploys whatever branch the checkout tracks, so the production
checkout has to be on `main`:

```bash
git -C /srv/apps/wravel-web checkout main
```

### 2. Server: a key that only runs deploy.sh

On the server, as the user that owns `/srv/apps/wravel-web` (it must be in the
`docker` group, since `deploy.sh` builds in Docker), generate a key used for
nothing else and allow it to run only `deploy.sh`:

```bash
ssh-keygen -t ed25519 -N '' -C 'github-actions wravel-web' -f ~/deploy_key
echo "command=\"/srv/apps/wravel-web/deploy/deploy.sh\",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty $(cat ~/deploy_key.pub)" >> ~/.ssh/authorized_keys
cat ~/deploy_key               # paste into DEPLOY_SSH_KEY_PROD (step 3), then:
rm ~/deploy_key ~/deploy_key.pub
```

Whatever a client holding this key asks for, sshd runs `deploy.sh` instead, and
nothing else. It matters because the repository is public and the key sits in
GitHub: a leak of it is a redeploy, not a shell on the server. A forced command
applies to one key, so this is a different key from wravel-server's and
wravel-manage's even on a shared host. The checkout's `git pull` also runs as
this user; the repository is public, so it needs no credentials for that.

Then, from your own machine, record the server's host key, which the workflow
pins:

```bash
ssh-keyscan -t ed25519 <server-host>
```

### 3. GitHub: repository secrets

Four repository secrets (Settings → Secrets and variables → Actions), named
like wravel-server's and wravel-manage's. The `_PROD` suffix leaves room for a
staging job with `_STAGING` ones.

| Secret                    | Value                                                     |
| ------------------------- | --------------------------------------------------------- |
| `DEPLOY_SSH_KEY_PROD`     | The private key from step 2                               |
| `DEPLOY_KNOWN_HOSTS_PROD` | The `ssh-keyscan` line, so CI refuses any other host key  |
| `DEPLOY_HOST_PROD`        | The server's hostname or IP                               |
| `DEPLOY_USER_PROD`        | The user whose `authorized_keys` holds the key            |

Paste the private key in on that settings page: it spans several lines, which
`gh secret set`'s prompt does not take. The other three can be set with the `gh`
CLI from your own machine (it prompts for the host and user):

```bash
ssh-keyscan -t ed25519 <server-host> | gh secret set DEPLOY_KNOWN_HOSTS_PROD -R sunxcollectiv/wravel-web
gh secret set DEPLOY_HOST_PROD -R sunxcollectiv/wravel-web
gh secret set DEPLOY_USER_PROD -R sunxcollectiv/wravel-web
```

The hostname and user are secrets rather than variables only so the log of a
public repository masks them. If the site shares wravel-server's host, the host,
user and known-hosts values are the same as in that repository; the key is not.

### 4. Try it

Actions → Deploy → Run workflow, or merge something into `main`. The log ends
with `live: build/current -> releases/<time>-<commit>`. If it fails instead:

- `Permission denied (publickey)`: the key in `DEPLOY_SSH_KEY_PROD` is not in
  `DEPLOY_USER_PROD`'s `authorized_keys`, or the user is wrong.
- `Host key verification failed`: `DEPLOY_KNOWN_HOSTS_PROD` is empty or for
  another host; redo the `ssh-keyscan`.
- `Not possible to fast-forward`, or `Your local changes to the following files
  would be overwritten by merge`: the checkout on the server has commits (the
  first) or uncommitted edits (the second) of its own. It is not a place to make
  changes; `git -C /srv/apps/wravel-web reset --hard origin/main` discards them
  and puts it back.
- Anything from `docker build`: the build itself failed, and the live release
  is untouched. It builds the same as `npm run build` locally.

A second server, for staging, gets its own `_STAGING` secrets and job in the
workflow, with its checkout on the staging branch.

## Changing the nginx site

The live site file is a copy that certbot has edited, so a change to
[`nginx.conf`](nginx.conf) here does not reach it. Make the same change in
`/etc/nginx/sites-available/wravel-web` by hand, then
`sudo nginx -t && sudo systemctl reload nginx`.

## Troubleshooting

nginx logs the reason for every error:

```bash
sudo tail -n 30 /var/log/nginx/error.log
```

| Error log says | Cause | Fix |
|---|---|---|
| `stat() ".../build/current/index.html" failed (13: Permission denied)` | nginx (`www-data`) cannot pass through a directory on the way to the build | See below |
| `open() ".../build/current/index.html" failed (2: No such file or directory)` | No release is live yet, or `build/current` points at one that was pruned | Run [`deploy.sh`](deploy.sh) |
| `rewrite or internal redirection cycle while internally redirecting to "/index.html"` | The live site file still has `try_files $uri /index.html;` without the `=404` | Add `=404` as in [`nginx.conf`](nginx.conf) (see [Changing the nginx site](#changing-the-nginx-site)); the real cause is one of the rows above |

For a permission error, `namei` shows each directory on the path. Every one
needs `x` for others (the last character of its mode):

```bash
namei -l /srv/apps/wravel-web/build/current/index.html
```

```bash
sudo chmod o+x /srv/apps /srv/apps/wravel-web
```

`o+x` lets nginx pass through without listing the directory. `deploy.sh` makes
`build/` and each release readable itself, and stops before publishing if a
directory above the checkout would block nginx, so this only comes up once.

## API access (CORS)

The site has no API calls yet. When it gets them, the browser will call
`https://api.wravel.app` from the site's own origin, and browsers only allow
that if the API says so in its response headers. nginx here adds nothing, so the
change is in wravel-server, not in this repo: register FastAPI's
`CORSMiddleware` on the app in `app/main.py`, listing the production and staging
site origins exactly (scheme and host, no path, no trailing slash). Open up
methods and headers only as far as the site's calls need; the public endpoints
are anonymous, so leave `allow_credentials` off unless the site ever sends
cookies.

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://wravel.app", "https://<staging-site-domain>"],
    allow_methods=["GET", "POST"],  # widen as the site's calls need
    allow_headers=["Content-Type"],
    allow_credentials=False,        # only if the site ever sends cookies
)
```

Local development is unaffected until the site calls the API from
`http://localhost:4630`; that origin would need adding on a local wravel-server
too, or the dev build could point at staging.
