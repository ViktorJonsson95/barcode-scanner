
const scanAgainButton = document.getElementById("scanAgainButton")

const cameraView = document.getElementById("cameraView");
const infoView = document.getElementById("infoView");
const loadingView = document.getElementById("loadingView");
const overlay = document.querySelector(".barcode-overlay");

const nameEl = document.getElementById("productName");
const brandEl = document.getElementById("productBrand");
const imageEl = document.getElementById("productImage");
const errorEl = document.getElementById("productError");
const imageFallbackEl = document.getElementById("productImageFallback");
const countriesEl = document.getElementById("productCountries");
const originsEl = document.getElementById("productOrigins");

let quaggaRunning = false;
let state = null;
let currentProduct = {
    barcode: null,
    name: null,
    brand: null,
    image: null,
    countries: null,
    origins: null,
    error: null
};



const mapOpenFoodFactsProduct = (product) => {
    return {
        name: product.product_name || null,
        brand: product.brands || null,
        image: product.image_small_url || null,
        countries: product.countries || null,
        origins: product.origins || null
    };
};



window.onload = () => {
    setState("camera");

};


const setState = (next) => {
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
const startBarcodeScanner = (onConfirmed) => {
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
            feedbackOnDetection();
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



const stopBarcodeScanner = () => {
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

const renderInfoView = () => {
    // reset
    nameEl.textContent = "";
    brandEl.textContent = "";
    countriesEl.textContent = "";
    originsEl.textContent = "";
    imageEl.src = "";
    imageEl.style.display = "none";
    imageFallbackEl.textContent = "";
    errorEl.hidden = true;

    if (currentProduct.error) {
        errorEl.textContent = currentProduct.error;
        errorEl.hidden = false;
        return;
    }

    nameEl.textContent = currentProduct.name || "Unknown";
    brandEl.textContent = currentProduct.brand || "Unknown";
    countriesEl.textContent = currentProduct.countries || "Unknown";
    originsEl.textContent = currentProduct.origins || "Unknown";

    // Image
    if (currentProduct.image) {
        imageEl.src = currentProduct.image;
        imageEl.style.display = "block";
    } else {
        imageFallbackEl.textContent = "No image available";
    }
};






const shutDownCapture = () => {
    stopBarcodeScanner();
}


const onBarcodeConfirmed = ({ code }) => {
    currentProduct.barcode = code;
    currentProduct.error = null;

    setTimeout(() => {
        setState("loading");
    }, 250);
};



const enterLoading = async () => {
    try {
        const data = await fetchProductByBarcode(currentProduct.barcode);

        if (data.status !== 1) {
            currentProduct.name = null;
            currentProduct.brand = null;
            currentProduct.image = null;
            currentProduct.error = "Product not found";
        } else {
            const product = data.product;

            Object.assign(
                currentProduct,
                mapOpenFoodFactsProduct(product)
            );
            currentProduct.error = null;
        }

        setState("info");
    } catch (err) {
        currentProduct.name = null;
        currentProduct.brand = null;
        currentProduct.image = null;
        currentProduct.error = "Network error";
        setState("info");
    }
};



const fetchProductByBarcode = async (barcode) => {
    const url = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;
    return generalFetch(url);
}


const generalFetch = async (url, options = {}) => {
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
        throw error;
    }
}

const feedbackOnDetection = () => {
    const flash = document.getElementById("flashOverlay");

    if (flash) {
        flash.classList.add("flash");
        setTimeout(() => flash.classList.remove("flash"), 150);
    }

    if (navigator.vibrate) {
        navigator.vibrate(80);
    }
}