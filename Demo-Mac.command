#!/bin/zsh -f
# Launch from the unzipped directory even when opened in Finder.
cd -- "${0:A:h}" || exit 1
for interpreter in /opt/homebrew/bin/python3 /usr/local/bin/python3 python3 python; do
  if "$interpreter" -I -c 'import sys, sqlite3, ssl; sys.exit(sys.version_info < (3,9))' >/dev/null 2>&1; then
    "$interpreter" -I server.py --open --demo --port 8733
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
