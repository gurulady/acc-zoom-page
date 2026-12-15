#!/bin/bash
# Health check for zoom.accprivateschool.com
# Auto-redeploys if site returns 404
# Usage: VERCEL_TOKEN=your_token ./health-check.sh

URL="https://zoom.accprivateschool.com/"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$URL")
LOGFILE="/root/.openclaw/workspace/acc-zoom-page/health-check.log"

echo "$(date): HTTP $STATUS" >> "$LOGFILE"

if [ "$STATUS" = "404" ] || [ "$STATUS" = "000" ]; then
  echo "$(date): SITE DOWN ($STATUS) — redeploying..." >> "$LOGFILE"
  cd /root/.openclaw/workspace/acc-zoom-page
  if [ -z "$VERCEL_TOKEN" ]; then
    echo "$(date): ERROR: VERCEL_TOKEN not set" >> "$LOGFILE"
    exit 1
  fi
  npx vercel --token "$VERCEL_TOKEN" --yes --prod >> "$LOGFILE" 2>&1
  echo "$(date): Redeploy complete" >> "$LOGFILE"
fi
