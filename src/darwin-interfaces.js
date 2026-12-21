const {execFile} = require("node:child_process");
const {promisify} = require("node:util");
const os = require("node:os");
const exec = promisify(execFile);

// Read live link state, interface order, IPv4 and the default route each time.
// DHCP leases, gateway tables and device vendor data are not displayed.
function parseInterfaces(output, addresses, defaultName) {
    const result = [];
    for (const section of output.trimEnd().split(/\r?\n(?=\S)/)) {
        const header = /^([^:\s]+):\s+flags=[0-9a-f]+<([^>]*)>/i.exec(section);
        if (!header) throw Error("Unexpected ifconfig header");
        if (!/^[ \t]+(?:inet6?|ether)[ \t]+\S/m.test(section)) continue;
        const [, iface, flags] = header;
        const status = /^[ \t]+status:[ \t]*(\S+)/im.exec(section)?.[1]?.toLowerCase();
        const rows = Object.hasOwn(addresses, iface) ? addresses[iface] : [];
        const ip4 = rows.find(row => row.family === "IPv4" || row.family === 4)?.address || "";
        result.push({
            iface, ip4, internal: flags.split(",").includes("LOOPBACK"),
            operstate: status === "active" ? "up" : status === "inactive" ? "down" : "unknown",
            default: iface === defaultName
        });
    }
    if (!result.length) throw Error("Empty ifconfig response");
    return result;
}

async function darwinInterfaces(si, read = exec, addresses = os.networkInterfaces) {
    try {
        const interfaces = addresses();
        const [{stdout}, defaultName] = await Promise.all([
            read("/sbin/ifconfig", ["-v"], {timeout: 2500, maxBuffer: 4 * 1024 * 1024}),
            si.networkInterfaceDefault()
        ]);
        return parseInterfaces(stdout, interfaces, defaultName);
    } catch {
        // Preserve the original provider on systems with a different output format.
        return si.networkInterfaces();
    }
}
module.exports = {darwinInterfaces, parseInterfaces};
