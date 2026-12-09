# studythingy

A small study site: flashcards, quizzes and notes per subject. No accounts; each person's progress is saved in their own browser.

## Add a set

Put your PDF or notes in `sources/` (it's gitignored), then ask Claude Code:

> make a set on enzymes from sources/bio-ch4.pdf

It follows `CLAUDE.md`: writes the cards, quiz and notes into `content/`, lists the set in `content/index.json`, and runs `python3 check.py`. Then push.

## Preview locally

```bash
python3 -m http.server 8000
```

Open http://localhost:8000.

## Host it on Proxmox

A Debian or Ubuntu LXC container is enough.

```bash
apt install -y nginx git
git clone <your repo url> /var/www/studythingy
```

If the repo is private, add a read-only deploy key on GitHub (repo settings, Deploy keys) for the container's SSH key.

Replace `/etc/nginx/sites-enabled/default` with:

```nginx
server {
    listen 80 default_server;
    root /var/www/studythingy;
    index index.html;

    # always check for new content after a pull
    add_header Cache-Control "no-cache";

    location ~ /\. { deny all; }
    location ~ ^/(sources/|check\.py|CLAUDE\.md|README\.md) { deny all; }
}
```

```bash
systemctl reload nginx
```

To publish new sets after pushing:

```bash
cd /var/www/studythingy && git pull
```
