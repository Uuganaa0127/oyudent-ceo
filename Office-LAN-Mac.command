#!/bin/zsh -f
# Launch from the unzipped directory even when opened in Finder.
cd -- "${0:A:h}" || exit 1
for interpreter in /opt/homebrew/bin/python3 /usr/local/bin/python3 python3 python; do
  if "$interpreter" -I -c 'import sys, sqlite3, ssl; sys.exit(sys.version_info < (3,9))' >/dev/null 2>&1; then
    print 'Office LAN testing opens port 8732 on all interfaces. Use a trusted private network.'
    print 'HTTP exposes passwords and receipts in transit. For real use, configure HTTPS per START-HERE.md.'
    read -r 'reply?Start the HTTP test server? [y/N] '
    [[ "$reply" == [yY] ]] || exit 0
    "$interpreter" -I server.py --lan --open
    result=$?
    if (( result != 0 && result != 130 )); then
      read -r 'reply?Press Return to close.'
    fi
    exit $result
  fi
done
print 'Python 3.9+ with SQLite and SSL is required. Install Python 3 from python.org, then try again.'
read -r 'reply?Press Return to close.'
exit 1
