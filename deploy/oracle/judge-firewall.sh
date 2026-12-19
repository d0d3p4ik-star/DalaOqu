#!/bin/sh
# Blocks network access for code executed by the DalaOqu Judge Worker.
#
# Everything the worker container starts on its own (DNS, HTTP, sockets to the
# host or the internet) is a NEW connection from the dq-judge bridge and is
# dropped. Replies to the web app's incoming requests (ESTABLISHED) pass.
# Idempotent: safe to run again; run after Docker has started.
set -eu
BR=dq-judge
CHAIN=DQ-JUDGE

iptables -N "$CHAIN" 2>/dev/null || iptables -F "$CHAIN"
iptables -A "$CHAIN" -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
iptables -A "$CHAIN" -j DROP

# container -> internet / other containers
iptables -C DOCKER-USER -i "$BR" -j "$CHAIN" 2>/dev/null || iptables -I DOCKER-USER -i "$BR" -j "$CHAIN"
# container -> this host (metadata service, SSH, Caddy, …)
iptables -C INPUT -i "$BR" -j "$CHAIN" 2>/dev/null || iptables -I INPUT -i "$BR" -j "$CHAIN"

echo "judge-firewall: outbound connections from $BR are blocked"
