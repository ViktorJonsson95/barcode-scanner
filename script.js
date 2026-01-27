
const scanAgainButton = document.getElementById("scanAgainButton")

const cameraView = document.getElementById("cameraView");
const infoView = document.getElementById("infoView");
const loadingView = document.getElementById("loadingView");

let quaggaRunning = false;
let state = null;
let currentProduct = {
    barcode: null,
    data: null,
    error: null
};





window.onload = () => {
    setState("camera");

};


function setState(next) {
    if (state === next) return;

    const prev = state;
    state = next;

    cameraView.hidden = state !== "camera";
    loadingView.hidden = state !== "loading";
    infoView.hidden = state !== "info";

    if (prev === "camera") {
        shutDownCapture();
    }

    if (state === "camera") {
        startBarcodeScanner(onBarcodeConfirmed);
    }

    if (state === "loading") {
        enterLoading();
    }

    if (state === "info") {
        renderInfoView();
    }
}



scanAgainButton.onclick = async () => {
    setState("camera");
};

// --------------------------------------------
function startBarcodeScanner(onConfirmed) {
    if (quaggaRunning) return;

    quaggaRunning = true;

    let lastCode = null;
    let hitCount = 0;
    const REQUIRED_HITS = 3;

    Quagga.init(
        {
            inputStream: {
                type: "LiveStream",
                target: document.getElementById("barcodeFeed"),
                constraints: {
                    facingMode: "environment"
                }
            },
            decoder: {
                readers: ["ean_reader", "ean_8_reader", "upc_reader"]
            },
            locate: true,
            locator: {
                patchSize: "medium",
                halfSample: true
            }
        },
        (err) => {
            if (err || !quaggaRunning) {
                console.error("Quagga init error:", err);
                quaggaRunning = false;
                return;
            }
            Quagga.start();
        }
    );

    Quagga.onDetected((result) => {
        if (!result || !result.codeResult || !result.codeResult.code) {
            return;
        }

        const code = result.codeResult.code;

        if (code === lastCode) {
            hitCount++;
        } else {
            lastCode = code;
            hitCount = 1;
        }

        if (hitCount >= REQUIRED_HITS) {
            stopBarcodeScanner();
            onConfirmed({ code, raw: result });
        }


    });

    Quagga.onProcessed((result) => {
        const ctx = Quagga.canvas?.ctx?.overlay;
        const canvas = Quagga.canvas?.dom?.overlay;

        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (result?.boxes) {
            result.boxes
                .filter(box => box !== result.box)
                .forEach(box => {
                    Quagga.ImageDebug.drawPath(
                        box,
                        { x: 0, y: 1 },
                        ctx,
                        { color: "rgba(255,255,255,0.3)", lineWidth: 2 }
                    );
                });
        }

        if (result?.box) {
            Quagga.ImageDebug.drawPath(
                result.box,
                { x: 0, y: 1 },
                ctx,
                { color: "#FFCC00", lineWidth: 4 }
            );
        }
    });
}



function stopBarcodeScanner() {
    if (!quaggaRunning) return;

    Quagga.offDetected();
    Quagga.offProcessed();
    Quagga.stop();
    quaggaRunning = false;

    document.getElementById("barcodeFeed").innerHTML = "";
}



// function handleBarcodeDetected(result) {
//     console.log("HANDLE DETECTED:", result);

//     currentProduct = {
//         source: "barcode",
//         identifier: result.codeResult.code,
//         image: null,
//         raw: result
//     };

//     setState("info");
// }


// ----------------------------------------------

function renderInfoView() {
    const pre = document.getElementById("rawData");

    if (currentProduct.error) {
        pre.textContent = currentProduct.error;
        return;
    }

    if (!currentProduct.data) {
        pre.textContent = "No product data";
        return;
    }

    const { product_name, brands } = currentProduct.data;

    pre.textContent = `
Product: ${product_name || "Unknown"}
Brand: ${brands || "Unknown"}
    `;
}



function shutDownCapture() {
    stopBarcodeScanner();
}


function onBarcodeConfirmed({ code, raw }) {
    currentProduct = {
        barcode: code,
        raw
    };

    setState("loading");
}

async function enterLoading() {
    try {
        const data = await fetchProductByBarcode(currentProduct.barcode);

        if (data.status !== 1) {
            currentProduct.error = "Product not found";
            currentProduct.data = null;
        } else {
            currentProduct.data = data.product;
            currentProduct.error = null;
        }

        setState("info");
    } catch (err) {
        currentProduct.error = "Network error";
        currentProduct.data = null;
        setState("info");
    }
}



async function fetchProductByBarcode(barcode) {
    const url = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;
    return generalFetch(url);
}


async function generalFetch(url, options = {}) {
    try {
        const response = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return await response.json();
    } catch (error) {
        console.error("Fetch failed:", error);
        throw error; // VIKTIGT
    }
}
