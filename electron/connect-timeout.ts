import net from 'node:net';

// Node drops each address of a host after 250 ms and tries the next. A slow line, or a server far
// away, needs longer than that just to connect, so every address failed. Two seconds also covers one
// lost packet; a dead IPv6 route costs that long before IPv4 is tried.
export const ADDRESS_CONNECT_MS = 2_000;

net.setDefaultAutoSelectFamilyAttemptTimeout(ADDRESS_CONNECT_MS);
