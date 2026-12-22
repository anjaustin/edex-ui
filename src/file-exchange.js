// Main process only. Node's rename discards the previous directory entry, so
// it cannot tell us which revision we actually displaced. Keep it until both
// sides of the exchange have been checked. Never fall back to plain rename.
const { promisify } = require("node:util");
const koffi = require("koffi");
const windows = process.platform === "win32";
const mac = process.platform === "darwin";
const lib = koffi.load(windows ? "kernel32.dll" : mac ? "/usr/lib/libSystem.B.dylib" : null);
const bind = signature => promisify(lib.func(signature).async);

let replace, metadata;
if (windows) {
    const swap = bind("int __stdcall ReplaceFileW(const char16_t *, const char16_t *, const char16_t *, unsigned int, void *, void *)");
    replace = async (temp, file, backup) => {
        // Flags 0: don't ignore errors merging attributes or ACLs.
        if (!await swap(file, temp, backup, 0, null, null)) {
            throw Error(`Windows could not replace the file. Check for a recovery copy at ${backup}.`);
        }
    };
} else if (mac) {
    const swap = bind("int renamex_np(const char *, const char *, unsigned int)");
    const copy = bind("int fcopyfile(int, int, void *, unsigned int)");
    const getattr = bind("int fgetattrlist(int, void *, void *, size_t, unsigned long)");
    const chflags = bind("int fchflags(int, uint32_t)");
    // sys/attr.h: attrlist (count, reserved, five bitmaps). Request just
    // ATTR_CMN_FLAGS on the already validated descriptor, avoiding stat ABI offsets.
    async function flags(fd) {
        const request = Buffer.alloc(24), result = Buffer.alloc(8);
        request.writeUInt16LE(5);
        request.writeUInt32LE(0x00040000, 4);
        if (await getattr(fd, request, result, result.length, 0) || result.readUInt32LE() !== result.length) {
            throw Error("Cannot inspect macOS file flags.");
        }
        return result.readUInt32LE(4);
    }
    replace = (temp, file) => swap(temp, file, 2); // RENAME_SWAP
    metadata = async (from, to) => {
        const original = await flags(from);
        // UF_HIDDEN, UF_NODUMP and UF_TRACKED can follow ordinary edited text.
        // Do not transplant immutable, compressed or system-managed state.
        if (original & ~0x8041) throw Error("Unsupported macOS file flags. Use an external editor.");
        if (await copy(from, to, null, 5)) throw Error("Cannot preserve file metadata."); // ACL | XATTR
        if (await flags(to) !== original &&
            (await chflags(to, original) || await flags(to) !== original)) throw Error("Cannot preserve macOS file flags.");
    };
} else if (process.platform === "linux") {
    const swap = bind("int renameat2(int, const char *, int, const char *, unsigned int)");
    replace = (temp, file) => swap(-100, temp, -100, file, 2); // AT_FDCWD, RENAME_EXCHANGE
    // Koffi 2.16 has no ssize_t alias. On Linux arm64 and x64 it is a
    // signed register-width integer; preserve the negative error return.
    const list = bind("intptr_t flistxattr(int, void *, size_t)");
    const get = bind("intptr_t fgetxattr(int, const char *, void *, size_t)");
    const set = bind("int fsetxattr(int, const char *, const void *, size_t, int)");
    metadata = async (from, to) => {
        const names = Buffer.alloc(65536); // Linux maximum xattr name list and value size
        const count = await list(from, names, names.length);
        if (count < 0) throw Error("Cannot inspect file attributes.");
        const value = Buffer.alloc(65536);
        for (const name of names.toString("utf8", 0, count).split("\0")) {
            // Do not transfer security capabilities onto modified content.
            if (!name.startsWith("user.") && name !== "system.posix_acl_access") continue;
            const size = await get(from, name, value, value.length);
            if (size < 0 || await set(to, name, value, size, 0)) throw Error("Cannot preserve file attributes.");
        }
    };
}

async function publish(temp, file, backup) {
    if (!replace || await replace(temp, file, backup)) {
        throw Error("This filesystem could not safely exchange files. Use an external editor.");
    }
}
module.exports = { publish, metadata };
