#!/bin/sh
set -eu

mongosh --quiet --host mongo:27017 --eval '
try {
  const config = rs.conf();
  if (config._id !== "rs0" || config.members.length !== 1 ||
      config.members[0].host !== "mongo:27017") quit(2);
} catch (error) {
  if (error.codeName !== "NotYetInitialized") throw error;
  rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] });
}'

for attempt in $(seq 1 30); do
  if mongosh --quiet --host mongo:27017 --eval 'quit(db.hello().isWritablePrimary ? 0 : 1)'; then
    exit 0
  fi
  sleep 2
done
echo "MongoDB did not elect a primary" >&2
exit 1
