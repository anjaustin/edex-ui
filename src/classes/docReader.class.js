class DocReader {
    constructor(opts) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = './dist/pdf.worker.mjs';
        const modalElementId = "modal_" + opts.modalId;
        const path = opts.path;
        const canvas = document.getElementById(modalElementId).querySelector(".pdf_canvas");
        const context = canvas.getContext('2d');
        const loadingTask = pdfjsLib.getDocument({ url: path, isEvalSupported: false,
            cMapUrl: "edex://ui/dist/cmaps/", cMapPacked: true, standardFontDataUrl: "edex://ui/dist/standard_fonts/",
            wasmUrl: "edex://ui/dist/wasm/" });
        let closed = false, rendering;
        this.dispose = () => {
            closed = true;
            rendering?.cancel();
            loadingTask.destroy().catch(console.warn);
        };
        const failed = error => {
            if (closed) return;
            pageRendering = false;
            document.getElementById(modalElementId).querySelector(".pdf_container").textContent = error.message;
        };
        let pdfDoc = null,
            pageNum = 1,
            pageRendering = false,
            pageNumPending = null,
            zoom = 100;

        this.renderPage = (num) => {
            pageRendering = true;
            pdfDoc.getPage(num).then(page => {
                if (closed) return;
                try {
                    const viewport = page.getViewport({scale: 1});
                    canvas.height = viewport.height;
                    canvas.width = viewport.width;
                    rendering = page.render({canvasContext: context, viewport});
                } catch (error) {
                    failed(error);
                    return;
                }
                rendering.promise.then(() => {
                    if (closed) return;
                    canvas.setAttribute("aria-label", `Page ${num} of ${pdfDoc.numPages}`);
                    pageRendering = false;
                    if (pageNumPending !== null) {
                        const next = pageNumPending;
                        pageNumPending = null;
                        this.renderPage(next);
                    }
                }, failed);
            }, failed);
            document.getElementById(modalElementId).querySelector(".page_num").textContent = num;
        }

        this.queueRenderPage = (num) => {
            if (pageRendering) {
                pageNumPending = num;
            } else {
                this.renderPage(num);
            }
        }

        this.onPrevPage = () => {
            if (pageNum <= 1) {
                return;
            }
            pageNum--;
            this.queueRenderPage(pageNum);
        }

        this.onNextPage = () => {
            if (!pdfDoc || pageNum >= pdfDoc.numPages) {
                return;
            }
            pageNum++;
            this.queueRenderPage(pageNum);
        }

        this.zoomIn = () => {
            if (zoom >= 200) {
                return;
            }
            zoom = zoom + 10;
            canvas.style.zoom = zoom + "%";
        }

        this.zoomOut = () => {
            if (zoom <= 50) {
                return;
            }
            zoom = zoom - 10;
            canvas.style.zoom = zoom + "%";
        }

        document.getElementById(modalElementId).querySelector(".previous_page").addEventListener('click', this.onPrevPage);
        document.getElementById(modalElementId).querySelector(".next_page").addEventListener('click', this.onNextPage);
        document.getElementById(modalElementId).querySelector(".zoom_in").addEventListener('click', this.zoomIn);
        document.getElementById(modalElementId).querySelector(".zoom_out").addEventListener('click', this.zoomOut);

        loadingTask.promise.then((pdfDoc_) => {
            if (closed) return;
            pdfDoc = pdfDoc_;
            document.getElementById(modalElementId).querySelector(".page_count").textContent = pdfDoc.numPages;
            this.renderPage(pageNum);
        }, failed);
    }
}

module.exports = {
    DocReader
};
