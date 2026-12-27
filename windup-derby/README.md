# Windup Derby on your own Wi-Fi

This is the same game as the online page, but the phones talk straight to your
laptop, so steering has almost no lag.

1. Install Node.js if you don't have it (nodejs.org).
2. In this folder, run `node server.js`
3. Open http://localhost:8080 on the laptop.
4. Put the phones on the same Wi-Fi and scan the code on the title screen.
5. Each phone warns about the certificate the first time. It is your own laptop's:
   choose Advanced (or Show Details) and continue. Tilt steering needs this step.

If phones can't reach the laptop, allow Node through the laptop's firewall. College
and office Wi-Fi often blocks devices from seeing each other; a phone hotspot works.

Keyboard: arrows steer and drive, Space drifts, Enter uses a gadget.
With two keyboard players: right Shift drifts for the arrows; WASD, left Shift and E
are the second player. P pauses, M mutes, F is full screen.
