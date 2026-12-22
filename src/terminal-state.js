// @xterm/addon-serialize covers the cells and most modes, but omits the
// scrolling region, cursor visibility, mouse encoding and unfinished input.
// Keep the dependency on xterm 6.0.0 internals here. No PTY input is replayed.
const paramArrays = ["params", "_subParams", "_subParamsIdx"];
const paramFlags = ["length", "_subParamsLength", "_rejectDigits", "_rejectSubDigits", "_digitIsSub"];

function capture(term) {
    const core = term._core;
    const parser = core._inputHandler._parser;
    const state = parser.currentState;
    // GROUND, ESC and CSI use only bounded numeric state. Other states can
    // involve partially executed string handlers. Keep the live emulator and
    // let the caller reattach the PTY instead of dropping part of a sequence.
    if (!Number.isInteger(state) || state < 0 || state > 6) {
        throw Error("A terminal control string is incomplete. Retry reload after output resumes.");
    }
    const params = parser._params;
    const buffers = core._bufferService.buffers;
    return {
        buffers: [buffers.normal, buffers.alt].map(({scrollTop, scrollBottom, x, y, savedX, savedY}) =>
            ({scrollTop, scrollBottom, x, y, savedX, savedY})),
        hidden: core.coreService.isCursorHidden,
        encoding: core.coreMouseService.activeEncoding,
        interim: core._inputHandler._stringDecoder._interim,
        join: parser.precedingJoinState,
        state, collect: parser._collect,
        arrays: state && paramArrays.map(name => Array.from(params[name])),
        flags: state && paramFlags.map(name => params[name])
    };
}

function apply(term, snapshot) {
    const core = term._core;
    const parser = core._inputHandler._parser;
    const buffers = core._bufferService.buffers;
    [buffers.normal, buffers.alt].forEach((buffer, i) => {
        const {scrollTop, scrollBottom, x, y, savedX, savedY} = snapshot.buffers[i];
        Object.assign(buffer, {scrollTop, scrollBottom, x, y, savedX, savedY});
    });
    core.coreService.isCursorHidden = snapshot.hidden;
    core.coreMouseService.activeEncoding = snapshot.encoding;
    core._inputHandler._stringDecoder._interim = snapshot.interim;
    parser.precedingJoinState = snapshot.join;
    if (snapshot.state) {
        parser.currentState = snapshot.state;
        parser._collect = snapshot.collect;
        paramArrays.forEach((name, i) => parser._params[name].set(snapshot.arrays[i]));
        paramFlags.forEach((name, i) => { parser._params[name] = snapshot.flags[i]; });
    }
}

module.exports = {capture, apply};
