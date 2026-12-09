#!/bin/bash
set -e

if [ -z "${MONGO_INITDB_ROOT_USERNAME:-}" ] || [ -z "${MONGO_INITDB_ROOT_PASSWORD:-}" ] ||
   [ -z "${MONGO_APP_USERNAME:-}" ] || [ -z "${MONGO_APP_PASSWORD:-}" ]; then
  echo "MongoDB root and application credentials must be configured." >&2
  exit 1
fi

if ! [[ "$MONGO_INITDB_ROOT_PASSWORD" =~ ^[A-Za-z0-9_-]+$ ]] ||
   [ "${#MONGO_INITDB_ROOT_PASSWORD}" -lt 32 ] ||
   [[ "$MONGO_INITDB_ROOT_PASSWORD" == replace-with-* ]]; then
  echo "MONGO_INITDB_ROOT_PASSWORD must be a non-placeholder value of at least 32 characters using only letters, digits, _ or -." >&2
  exit 1
fi

if ! [[ "$MONGO_APP_USERNAME" =~ ^[A-Za-z0-9_-]+$ ]] ||
   ! [[ "$MONGO_APP_PASSWORD" =~ ^[A-Za-z0-9_-]+$ ]] ||
   [ "${#MONGO_APP_PASSWORD}" -lt 32 ] ||
   [[ "$MONGO_APP_USERNAME" == replace-with-* ]] ||
   [[ "$MONGO_APP_PASSWORD" == replace-with-* ]]; then
  echo "Mongo app credentials must be non-placeholder values using only letters, digits, _ or -, with a password of at least 32 characters." >&2
  exit 1
fi

mongosh --quiet \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --eval "db.getSiblingDB('wordloom').createUser({ user: '$MONGO_APP_USERNAME', pwd: '$MONGO_APP_PASSWORD', roles: [{ role: 'readWrite', db: 'wordloom' }] })"
