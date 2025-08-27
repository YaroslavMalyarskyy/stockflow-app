// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAZOCA3OhbKFhiMfJ6c1vzMVHh08L5n0mU",
  authDomain: "tetsstockflow.firebaseapp.com",
  databaseURL: "https://tetsstockflow-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "tetsstockflow",
  storageBucket: "tetsstockflow.firebasestorage.app",
  messagingSenderId: "778348580421",
  appId: "1:778348580421:web:befb33ebe922c468241d2c",
  measurementId: "G-980EJRZ5E7"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

// Firebase Database References
const db = firebase.database();
const currentRestockRef = db.ref('currentRestock');
const restockHistoryRef = db.ref('restockHistory');
const itemsRef = db.ref('items'); // Master list of items

// --- DOM Element References ---
const currentRestockScreen = document.getElementById('current-restock-screen');
const selectItemsScreen = document.getElementById('select-items-screen');
const historyButton = document.getElementById('historyButton');
const plusButton = document.getElementById('plusButton'); // Renamed from itemsButton
const currentRestockHeader = document.getElementById('currentRestockHeader');
const noRestockMessage = document.getElementById('noRestockMessage');
const noItemsMessage = document.getElementById('noItemsMessage');
const restockItemsList = document.getElementById('restockItemsList');
const restockFooter = document.getElementById('restockFooter');
const shareButton = document.getElementById('shareButton');
const moveToHistoryButton = document.getElementById('moveToHistoryButton'); // Renamed from finishButton

// References for the new select-items-screen
const unselectedItemsList = document.getElementById('unselectedItemsList'); // This will hold items to choose from
const addNewMasterItemButton = document.getElementById('addNewMasterItemButton');
const nextButton = document.getElementById('nextButton');

// References for the new master item modal
const newMasterItemModalElement = document.getElementById('newMasterItemModal');
const newMasterItemModal = new bootstrap.Modal(newMasterItemModalElement);
const newMasterItemNameInput = document.getElementById('newMasterItemNameInput');
const newMasterItemCodeNameInput = document.getElementById('newMasterItemCodeNameInput');
const newMasterItemCategorySelect = document.getElementById('newMasterItemCategorySelect');
const newMasterItemAmountInput = document.getElementById('newMasterItemAmountInput');
const saveNewMasterItemButton = document.getElementById('saveNewMasterItemButton');

// History Offcanvas
const historyOffcanvasElement = document.getElementById('historyOffcanvas');
const historyOffcanvas = new bootstrap.Offcanvas(historyOffcanvasElement);
const historyList = document.getElementById('historyList');
const noHistoryMessage = document.getElementById('noHistoryMessage');

// Toast Element
const toastLiveExample = document.getElementById('liveToast');
const toastBootstrap = bootstrap.Toast.getOrCreateInstance(toastLiveExample);

// --- Global State Variables ---
let currentActiveRestockData = null; // Data for the restock currently displayed or in progress
let allAvailableItems = {}; // Master list of all items fetched from Firebase 'items' node
let currentViewMode = 'no_restock'; // Tracks what's currently displayed: 'no_restock', 'current_live_restock', 'historical_initial', 'historical_static', 'selecting_items'
let justFinishedRestock = false; // Flag to handle UI after finishing a restock

// --- NEW GLOBAL STATE FOR SELECTION PROCESS ---
// temporarySelectedItems: Stores items selected in the 'select-items-screen' before committing to currentRestock
// Keys are item IDs, values are { name: ..., amount: ..., checked: ... }
let temporarySelectedItems = {};
// temporaryNewMasterItems: Stores newly created master items (not yet in 'items' node) during the selection process
// Keys are temporary IDs, values are { name: ..., codeName: ..., category: ... }
let temporaryNewMasterItems = {};
// --- END NEW GLOBAL STATE ---

// Listener detachment function for current restock (will be redefined below)
let detachCurrentRestockListener = null;


// --- Core Functions ---

/**
 * Initializes the app by fetching the current restock status and master items.
 */
function initializeApp() {
    // Hide all screens initially, then show the correct one
    currentRestockScreen.classList.add('d-none');
    selectItemsScreen.classList.add('d-none');

    currentRestockRef.once('value', (currentSnap) => {
        if (currentSnap.exists() && currentSnap.val() !== null) {
            currentActiveRestockData = currentSnap.val();
            renderCurrentRestock(currentActiveRestockData);
        } else {
            // If no active 'currentRestock', always display the 'no restock' message.
            // We no longer display historical restock on initial load.
            currentActiveRestockData = null;
            renderCurrentRestock(null);
        }
        // Always show the current restock screen after initialization
        currentRestockScreen.classList.remove('d-none');

        attachCurrentRestockLiveListener();
        setupGlobalEventListeners(); // Changed from setupActionButtonListener to be more encompassing
        fetchAllMasterItems(); // Ensure master items are fetched
    }, (error) => {
        console.error("Error fetching current restock on initial load:", error);
        currentActiveRestockData = null;
        renderCurrentRestock(null);
        currentRestockScreen.classList.remove('d-none'); // Show the screen even on error
        attachCurrentRestockLiveListener();
        setupGlobalEventListeners();
        fetchAllMasterItems();
    });
}

/**
 * Fetches all master items from Firebase.
 */
function fetchAllMasterItems() {
    itemsRef.once('value', (snapshot) => {
        allAvailableItems = snapshot.val() || {};
        console.log("Master items list updated:", allAvailableItems);
    }, (error) => {
        console.error("Error fetching master items:", error);
    });
}

/**
 * Attaches a live listener to the current restock.
 */
function attachCurrentRestockLiveListener() {
    // Detach any existing listener first to prevent duplicates
    if (detachCurrentRestockListener) {
        detachCurrentRestockListener();
    }

    const listenerFunction = currentRestockRef.on('value', (snapshot) => {
        const data = snapshot.val();
        if (currentViewMode !== 'historical_static') { // Only update live view if not viewing history
            currentActiveRestockData = data;
            renderCurrentRestock(data);
            setupGlobalEventListeners(); // Re-evaluate action button state
        }
    }, (error) => {
        console.error("Error fetching current restock (live listener):", error);
        if (currentViewMode !== 'historical_static') {
            currentActiveRestockData = null;
            renderCurrentRestock(null);
            setupGlobalEventListeners();
        }
    });

    // Store a function that can detach this listener
    detachCurrentRestockListener = () => currentRestockRef.off('value', listenerFunction);
}

/**
 * Detaches the live listener for the current restock.
 */
function detachCurrentRestockLiveListener() {
    if (detachCurrentRestockListener) {
        detachCurrentRestockListener();
        detachCurrentRestockListener = null; // Clear the reference
        console.log("Live current restock listener detached.");
    }
}

/**
 * Renders the UI based on the current restock data.
 * @param {object|null} dataToRender - The current restock data or null if no active restock.
 */
function renderCurrentRestock(dataToRender = null) {
    noRestockMessage.classList.add('d-none');
    noItemsMessage.classList.add('d-none');

    if (dataToRender === null) {
        if (justFinishedRestock) {
            justFinishedRestock = false;
            restockItemsList.innerHTML = ''; // Clear existing content
            displayLatestHistory(); // Try to display the newly finished history
            setupGlobalEventListeners(); // Re-evaluate action button state
            return;
        }

        // If we are currently displaying history, DO NOT clear or show "no restock"
        if (currentViewMode === 'historical_initial' || currentViewMode === 'historical_static') {
            restockFooter.classList.add('d-none');
            return;
        }

        // Default: No active restock AND not in history view
        restockItemsList.innerHTML = '';
        noRestockMessage.classList.remove('d-none');
        currentRestockHeader.textContent = '';
        restockFooter.classList.add('d-none');
        currentViewMode = 'no_restock';
    } else { // There's an active restock
        restockItemsList.innerHTML = '';
        restockFooter.classList.remove('d-none');

        const restockItems = dataToRender.items || {};
        const itemIds = Object.keys(restockItems);

        if (itemIds.length === 0) {
            noItemsMessage.classList.remove('d-none');
            currentRestockHeader.textContent = `Current Restock: No items yet!`;
        } else {
            noItemsMessage.classList.add('d-none');
            document.getElementById('noItemsMessage').innerHTML = 'No items in this restock. Press "Items" to add some!'; // Reset default message

            currentRestockHeader.textContent = `Current Restock: ${dataToRender.dateFormatted} ${dataToRender.timeFormatted}`;

            itemIds.forEach(itemId => {
                const item = restockItems[itemId];
                const listItem = document.createElement('div');
                listItem.classList.add('list-group-item', 'd-flex', 'justify-content-between', 'align-items-center');
                if (item.checked) {
                    listItem.classList.add('item-list-item-checked');
                }
                const leftContent = document.createElement('div');
                const checkboxId = `checkbox-${itemId}`;
                leftContent.innerHTML = `
                    <div class="form-check form-check-inline me-3">
                        <input class="form-check-input" type="checkbox" id="${checkboxId}" ${item.checked ? 'checked' : ''}>
                        <label class="form-check-label" for="${checkboxId}">${item.name}</label>
                    </div>
                `;
                listItem.appendChild(leftContent);
                const rightContent = document.createElement('div');
                rightContent.innerHTML = `
                    <input type="text" class="form-control w-25 text-end item-amount-input"
                           value="${item.amount > 0 ? String(item.amount) : ''}"
                           inputmode="numeric" pattern="[0-9]*" min="0" data-item-id="${itemId}">
                    <button class="btn btn-sm btn-outline-danger delete-item-btn" data-item-id="${itemId}">
                        <i class="bi bi-trash"></i>
                    </button>
                `;
                listItem.appendChild(rightContent);

                // Attach event listeners for current restock items
                listItem.querySelector(`#${checkboxId}`).addEventListener('change', (e) => {
                    toggleItemChecked(itemId, e.target.checked);
                });
                listItem.querySelector('.delete-item-btn').addEventListener('click', () => {
                    deleteItemFromCurrentRestock(itemId);
                });
                listItem.querySelector('.item-amount-input').addEventListener('change', (e) => {
                    updateItemAmountInCurrentRestock(itemId, parseInt(e.target.value, 10));
                });

                restockItemsList.appendChild(listItem);
            });
        }
        currentViewMode = 'current_live_restock';
    }
    setupGlobalEventListeners(); // Update button states after render
}

/**
 * Displays the most recent historical restock.
 */
function displayLatestHistory() {
    restockHistoryRef.once('value', (historySnap) => {
        let allHistoricalRestocks = [];
        if (historySnap.exists()) {
            historySnap.forEach((dateSnap) => {
                dateSnap.forEach((restockSnap) => {
                    allHistoricalRestocks.push(restockSnap.val());
                });
            });
        }

        if (allHistoricalRestocks.length > 0) {
            allHistoricalRestocks.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            const mostRecentHistory = allHistoricalRestocks[0];
            currentActiveRestockData = null; // Ensure no active restock state
            displayHistoricalOnInitialLoad(mostRecentHistory); // This will set currentViewMode to 'historical_initial'
        } else {
            currentActiveRestockData = null;
            renderCurrentRestock(null); // Display "no restock in progress" message
        }
        setupGlobalEventListeners(); // Ensure action button is updated after rendering history
    }, (error) => {
        console.error("Error displaying latest history:", error);
        currentActiveRestockData = null;
        renderCurrentRestock(null);
        setupGlobalEventListeners();
    });
}

/**
 * Renders a static historical restock view.
 * @param {object} historicalRestock - The historical restock data.
 */
function displayHistoricalOnInitialLoad(historicalRestock) {
    restockItemsList.innerHTML = '';
    noRestockMessage.classList.add('d-none');
    noItemsMessage.classList.add('d-none');
    restockFooter.classList.add('d-none'); // Hide footer for historical view

    currentRestockHeader.textContent = `History: ${historicalRestock.dateFormatted} ${historicalRestock.timeFormatted}`;

    const items = historicalRestock.items || {};
    if (Object.keys(items).length === 0) {
        noItemsMessage.classList.remove('d-none');
        noItemsMessage.textContent = 'No items recorded for this historical restock.';
    } else {
        noItemsMessage.classList.add('d-none');
    }

    Object.keys(items).forEach(itemId => {
        const item = items[itemId];
        const listItem = document.createElement('div');
        listItem.classList.add('list-group-item', 'd-flex', 'justify-content-between', 'align-items-center');
        if (item.checked) {
            listItem.classList.add('item-list-item-checked');
        }
        listItem.innerHTML = `
            <div class="form-check form-check-inline me-3">
                <input class="form-check-input" type="checkbox" disabled ${item.checked ? 'checked' : ''}>
                <label class="form-check-label">${item.name}</label>
            </div>
            <span><span class="badge bg-secondary rounded-pill">${item.amount}</span></span>
        `;
        restockItemsList.appendChild(listItem);
    });
    currentViewMode = 'historical_initial';
}

/**
 * Toggles the checked status of an item in the current restock.
 * @param {string} itemId - The ID of the item.
 * @param {boolean} checked - The new checked status.
 */
function toggleItemChecked(itemId, checked) {
    currentRestockRef.child('items').child(itemId).update({ checked: checked })
        .then(() => {
            console.log(`Item ${itemId} checked status updated to ${checked}`);
        })
        .catch(error => console.error("Error updating item checked status:", error));
}

/**
 * Deletes an item from the current restock.
 * @param {string} itemId - The ID of the item to delete.
 */
function deleteItemFromCurrentRestock(itemId) {
    if (confirm("Are you sure you want to delete this item from the current restock?")) {
        currentRestockRef.child('items').child(itemId).remove()
            .then(() => {
                console.log(`Item ${itemId} deleted from current restock.`);
                displayToast("Item removed from restock.", 'success');
            })
            .catch(error => console.error("Error deleting item from restock:", error));
    }
}

/**
 * Updates the amount of an item in the current restock.
 * @param {string} itemId - The ID of the item.
 * @param {number} newAmount - The new amount.
 */
function updateItemAmountInCurrentRestock(itemId, newAmount) {
    if (newAmount < 0 || isNaN(newAmount)) {
        displayToast("Amount must be a non-negative number.", 'danger');
        return;
    }
    currentRestockRef.child('items').child(itemId).update({ amount: newAmount })
        .then(() => {
            console.log(`Item ${itemId} amount updated to ${newAmount}`);
            displayToast("Item amount updated.", 'success');
        })
        .catch(error => console.error("Error updating item amount:", error));
}


/**
 * Finishes the current restock and moves it to history.
 */
function finishCurrentRestock() {
    if (!currentActiveRestockData || Object.keys(currentActiveRestockData.items || {}).length === 0) {
        displayToast("Cannot finish restock: No items in the current restock.", 'warning');
        return;
    }

    if (confirm("Are you sure you want to finish and save this restock to history?")) {
        const finishedRestock = { ...currentActiveRestockData };
        finishedRestock.status = 'finished';

        // Get actual timestamp for consistent sorting in history
        finishedRestock.timestamp = firebase.database.ServerValue.TIMESTAMP;

        // Create date key (e.g., "2025-08-09") for Firebase structure
        const date = new Date();
        const dateKey = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;

        restockHistoryRef.child(dateKey).push(finishedRestock)
            .then(() => {
                console.log("Restock saved to history.");
                justFinishedRestock = true; // Set flag BEFORE removing current restock
                return currentRestockRef.remove(); // This triggers the listener
            })
            .then(() => {
                displayToast("Restock finished and saved to history!", 'success');
            })
            .catch(error => console.error("Error finishing restock:", error));
    }
}

/**
 * Handles sharing the current restock data.
 */
function shareCurrentRestock() {
    if (!currentActiveRestockData || Object.keys(currentActiveRestockData.items || {}).length === 0) {
        displayToast("No items in the current restock to share.", 'warning');
        return;
    }

    let shareText = `Current StockFlow Restock (${currentActiveRestockData.dateFormatted} ${currentActiveRestockData.timeFormatted}):\n\n`;
    Object.keys(currentActiveRestockData.items).forEach(itemId => {
        const item = currentActiveRestockData.items[itemId];
        shareText += `${item.name}: ${item.amount} ${item.checked ? '(Checked)' : ''}\n`;
    });

    if (navigator.share) {
        navigator.share({
            title: 'StockFlow Restock',
            text: shareText
        })
        .then(() => console.log('Share successful'))
        .catch((error) => console.error('Error sharing:', error));
    } else {
        // Fallback for browsers that do not support navigator.share
        navigator.clipboard.writeText(shareText)
            .then(() => displayToast("Restock details copied to clipboard!", 'info'))
            .catch(err => console.error('Could not copy text: ', err));
    }
}

// --- History Offcanvas Functions ---

/**
 * Renders the list of historical restocks in the offcanvas sidebar.
 */
function renderHistoricalRestocksSidebar() {
    restockHistoryRef.once('value', (snapshot) => {
        const historyData = snapshot.val();
        historyList.innerHTML = ''; // Clear previous list

        if (!historyData) {
            noHistoryMessage.classList.remove('d-none');
            return;
        }
        noHistoryMessage.classList.add('d-none');

        let allEntries = [];
        Object.keys(historyData).forEach(dateKey => {
            Object.keys(historyData[dateKey]).forEach(restockId => {
                const restock = historyData[dateKey][restockId];
                allEntries.push({ ...restock, dateKey: dateKey, id: restockId });
            });
        });

        allEntries.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)); // Sort by most recent

        allEntries.forEach(entry => {
            const listItem = document.createElement('a');
            listItem.href = "#";
            listItem.classList.add('list-group-item', 'list-group-item-action');
            listItem.innerHTML = `
                <div class="d-flex w-100 justify-content-between">
                    <h6 class="mb-1">Restock on ${entry.dateFormatted}</h6>
                    <small>${entry.timeFormatted}</small>
                </div>
                <small>Items: ${Object.keys(entry.items || {}).length}</small>
            `;
            listItem.addEventListener('click', (e) => {
                e.preventDefault();
                viewHistoricalRestock(entry.dateKey, entry.id);
            });
            historyList.appendChild(listItem);
        });
    }, (error) => {
        console.error("Error fetching restock history:", error);
        noHistoryMessage.classList.remove('d-none');
    });
}

/**
 * Displays a specific historical restock in the main view.
 * @param {string} date - The date key of the historical restock.
 * @param {string} restockId - The ID of the specific restock entry.
 */
function viewHistoricalRestock(date, restockId) {
    historyOffcanvas.hide(); // Close history sidebar

    detachCurrentRestockLiveListener(); // Stop live updates for current restock

    restockHistoryRef.child(date).child(restockId).once('value', (snapshot) => {
        const historicalRestock = snapshot.val();
        if (historicalRestock) {
            restockItemsList.innerHTML = '';
            noRestockMessage.classList.add('d-none');
            noItemsMessage.classList.add('d-none');
            restockFooter.classList.add('d-none');

            // Change plusButton to "Back to Current"
            plusButton.classList.replace('btn-success', 'btn-secondary');
            plusButton.innerHTML = '<i class="bi bi-arrow-return-left"></i> Back to Current';
            plusButton.onclick = () => {
                showScreen('current-restock-screen'); // Ensure we are on the main screen
                attachCurrentRestockLiveListener(); // Re-attach live listener
                plusButton.classList.replace('btn-secondary', 'btn-success'); // Restore original look
                plusButton.innerHTML = '<i class="bi bi-plus-lg"></i>'; // Restore original icon
                setupGlobalEventListeners(); // Re-assign its primary function
            };

            currentRestockHeader.textContent = `History: ${historicalRestock.dateFormatted} ${historicalRestock.timeFormatted}`;

            const items = historicalRestock.items || {};
            if (Object.keys(items).length === 0) {
                noItemsMessage.classList.remove('d-none');
                noItemsMessage.textContent = 'No items recorded for this historical restock.';
            } else {
                 noItemsMessage.classList.add('d-none');
                 document.getElementById('noItemsMessage').innerHTML = 'No items in this restock. Press "Items" to add some!'; // Reset default message
            }

            Object.keys(items).forEach(itemId => {
                const item = items[itemId];
                const listItem = document.createElement('div');
                listItem.classList.add('list-group-item', 'd-flex', 'justify-content-between', 'align-items-center');
                if (item.checked) {
                    listItem.classList.add('item-list-item-checked');
                }
                listItem.innerHTML = `
                    <div class="form-check form-check-inline me-3">
                        <input class="form-check-input" type="checkbox" disabled ${item.checked ? 'checked' : ''}>
                        <label class="form-check-label">${item.name}</label>
                    </div>
                    <span><span class="badge bg-secondary rounded-pill">${item.amount}</span></span>
                `;
                restockItemsList.appendChild(listItem);
            });
            currentViewMode = 'historical_static';
            showScreen('current-restock-screen'); // Display this on the main screen area
        } else {
            console.warn("Historical restock not found:", date, restockId);
            displayToast("Could not load historical restock details.", 'danger');
            attachCurrentRestockLiveListener(); // Ensure we return to a sane state
            setupGlobalEventListeners(); // Re-configure button
        }
    }).catch(error => {
        console.error("Firebase error fetching historical restock:", error);
        displayToast("Error loading historical restock. See console for details.", 'danger');
        attachCurrentRestockLiveListener(); // Ensure we return to a sane state
        setupGlobalEventListeners(); // Re-configure button
    });
}


// --- Utility Functions ---

/**
 * Displays a Bootstrap toast message.
 * @param {string} message - The message to display.
 * @param {'success'|'danger'|'info'|'warning'} type - The type of toast (sets background color).
 */
function displayToast(message, type = 'info') {
    toastLiveExample.className = 'toast align-items-center border-0'; // Reset classes
    toastLiveExample.classList.add(`text-bg-${type}`);
    toastLiveExample.querySelector('.toast-body').textContent = message;
    toastBootstrap.show();
}

/**
 * Shows a specific screen by hiding others.
 * @param {string} screenId - The ID of the screen div to show.
 */
function showScreen(screenId) {
    currentRestockScreen.classList.add('d-none');
    selectItemsScreen.classList.add('d-none');
    // Add other screens here as they are created

    document.getElementById(screenId).classList.remove('d-none');
}


// --- Event Listeners and Setup ---

/**
 * Sets up all global event listeners for buttons and input changes.
 */
function setupGlobalEventListeners() {
    // Top-right "+" button (or "Back to Current" when viewing history)
    // Its primary role is to go to the select items screen
    if (plusButton.innerHTML.includes('Back to Current')) {
        // If it's already "Back to Current", its onclick is set by viewHistoricalRestock.
        // Don't override it here for current restock.
    } else {
        plusButton.onclick = () => {
            // Clear temporary selection when starting a new selection process
            temporarySelectedItems = {};
            temporaryNewMasterItems = {};
            currentViewMode = 'selecting_items'; // Set mode to reflect current screen
            initializeSelectItemsScreen(); // Populate the selection list
            showScreen('select-items-screen');
        };
    }


    // History button
    historyButton.onclick = () => {
        renderHistoricalRestocksSidebar();
        historyOffcanvas.show();
    };

    // "Move to History" button
    moveToHistoryButton.onclick = () => {
        finishCurrentRestock();
    };

    // Share button
    shareButton.onclick = () => {
        shareCurrentRestock();
    };

    // "New Item" button on the select-items-screen
    addNewMasterItemButton.onclick = () => {
        // Clear new item modal inputs
        newMasterItemNameInput.value = '';
        newMasterItemCodeNameInput.value = '';
        newMasterItemCategorySelect.value = '';
        newMasterItemAmountInput.value = '0'; // Default to 0
        newMasterItemModal.show();
    };

    // "Save Item" button inside the new master item modal
    saveNewMasterItemButton.onclick = () => {
        addNewMasterItemToTemporarySelection();
    };

    // "Next" button on the select-items-screen
    nextButton.onclick = () => {
        navigateToChosenItemsScreen();
    };
}


// --- New Flow Placeholder Functions ---

/**
 * Initializes and renders the "Select Items" screen.
 * This function will populate unselectedItemsList with all available items
 * and allow users to enter amounts.
 */
function initializeSelectItemsScreen() {
    console.log("Initializing select items screen...");
    unselectedItemsList.innerHTML = ''; // Clear previous content

    const fragment = document.createDocumentFragment();

    // Combine allAvailableItems and temporaryNewMasterItems for display
    const allItemsToDisplay = { ...allAvailableItems };
    Object.keys(temporaryNewMasterItems).forEach(tempId => {
        allItemsToDisplay[tempId] = temporaryNewMasterItems[tempId];
    });

    Object.keys(allItemsToDisplay).forEach(itemId => {
        const item = allItemsToDisplay[itemId];
        const listItem = document.createElement('li');
        listItem.classList.add('list-group-item', 'd-flex', 'justify-content-between', 'align-items-center', 'item-row');
        // Use itemId as data-item-id to link back to the actual item or temporary ID
        listItem.setAttribute('data-item-id', itemId);

        // Check if this item is already in temporarySelectedItems
        const currentAmount = temporarySelectedItems[itemId] ? temporarySelectedItems[itemId].amount : 0;
        if (currentAmount > 0) {
            listItem.classList.add('selected');
        }

        const span = document.createElement('span');
        span.textContent = item.name;

        const input = document.createElement('input');
        input.type = 'text'; // Use text, with inputmode/pattern for numeric keyboard
        input.className = 'form-control w-25 text-end item-amount-input';
        input.value = currentAmount > 0 ? String(currentAmount) : ''; // Handle 0 amount
        input.setAttribute('inputmode', 'numeric');
        input.setAttribute('pattern', '[0-9]*');
        input.min = '0'; // For validation

        // Assign unique IDs and names for inputs (good practice for forms)
        input.id = `select-item-amount-${itemId}`;
        input.name = `select_item_amount_${itemId}`;

        listItem.appendChild(span);
        listItem.appendChild(input);

        fragment.appendChild(listItem);
    });

    unselectedItemsList.appendChild(fragment);

    // Attach event listener for the inputs on this screen via delegation
    // This listener needs to update the temporarySelectedItems
    // This part assumes a global listener for unselectedItemsList is already active or will be set up.
    // Let's add a specific one for this screen to make it clear.
    // It's crucial to attach this only ONCE when the app starts, or handle its detachment if
    // initializeSelectItemsScreen is called multiple times without full page reload.
    // For simplicity, let's assume this listener is attached once.
}


/**
 * Handles adding a new master item and/or adding it to the temporary selection.
 */
function addNewMasterItemToTemporarySelection() {
    const itemName = newMasterItemNameInput.value.trim();
    const itemCodeName = newMasterItemCodeNameInput.value.trim();
    const itemAmount = parseInt(newMasterItemAmountInput.value, 10);
    const itemCategory = newMasterItemCategorySelect.value || null; // Ensure it's null if empty string

    if (!itemName) {
        displayToast("Please enter a name for the new item.", 'warning');
        return;
    }
    if (isNaN(itemAmount) || itemAmount < 0) {
        displayToast("Amount must be a non-negative number.", 'warning');
        return;
    }

    // Check if item name already exists in existing master items or temporary new items
    const nameExists = Object.values(allAvailableItems).some(item => item.name.toLowerCase() === itemName.toLowerCase()) ||
                       Object.values(temporaryNewMasterItems).some(item => item.name.toLowerCase() === itemName.toLowerCase());
    if (nameExists) {
        displayToast(`An item with the name "${itemName}" already exists.`, 'warning');
        return;
    }

    const newItemData = { name: itemName, codeName: itemCodeName, category: itemCategory };

    // Generate a temporary ID for the new item. This ID will be replaced by Firebase's push() key later.
    const tempItemId = `temp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    temporaryNewMasterItems[tempItemId] = newItemData; // Add to temporary new master items

    // If an amount is provided, add it to temporarySelectedItems for the current restock selection
    if (itemAmount > 0) {
        temporarySelectedItems[tempItemId] = {
            name: itemName,
            amount: itemAmount,
            checked: false // Default to unchecked for new additions
        };
    }

    // Clear the form and close the modal
    newMasterItemNameInput.value = '';
    newMasterItemCodeNameInput.value = '';
    newMasterItemCategorySelect.value = '';
    newMasterItemAmountInput.value = '0';
    newMasterItemModal.hide();

    // Re-initialize the select items screen to immediately show the newly added master item
    initializeSelectItemsScreen();
    displayToast("New item added to selection list!", 'success');
}


/**
 * Processes the selected items from the "Select Items" screen and applies them
 * to the current restock. This involves updating Firebase.
 */
function navigateToChosenItemsScreen() {
    console.log("Processing selected items and navigating to current restock screen...");

    // First, save any *new* master items to Firebase 'items' node permanently
    const saveNewMasterItemsPromises = Object.keys(temporaryNewMasterItems).map(tempId => {
        const itemData = temporaryNewMasterItems[tempId];
        // Use Firebase push() to get a real ID, then update temporarySelectedItems with real ID
        const newItemRef = itemsRef.push(itemData);
        const newRealItemId = newItemRef.key;

        // If this new item was also selected for the current restock, update its ID in temporarySelectedItems
        if (temporarySelectedItems[tempId]) {
            temporarySelectedItems[newRealItemId] = temporarySelectedItems[tempId];
            delete temporarySelectedItems[tempId]; // Remove the old temporary entry
        }
        return newItemRef.set(itemData); // Commit to Firebase
    });

    Promise.all(saveNewMasterItemsPromises)
        .then(() => {
            console.log("All new master items saved to Firebase.");
            // Update allAvailableItems with newly added master items
            fetchAllMasterItems(); // Re-fetch to ensure allAvailableItems is up-to-date

            // Now, commit the final temporarySelectedItems to the current restock
            let restockUpdate = {};
            Object.keys(temporarySelectedItems).forEach(itemId => {
                restockUpdate[itemId] = temporarySelectedItems[itemId];
            });

            // If no current restock exists, create a new one
            if (!currentActiveRestockData) {
                currentRestockRef.set({
                    dateFormatted: new Date().toLocaleDateString('en-GB'),
                    timeFormatted: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
                    timestamp: firebase.database.ServerValue.TIMESTAMP,
                    items: restockUpdate // Initial items
                })
                .then(() => {
                    displayToast("New restock started with selected items!", 'success');
                    temporarySelectedItems = {}; // Clear temporary selection
                    temporaryNewMasterItems = {}; // Clear temporary new items
                    showScreen('current-restock-screen');
                })
                .catch(error => {
                    console.error("Error starting new restock:", error);
                    displayToast("Failed to start new restock.", 'danger');
                });
            } else {
                // If a restock exists, update its items
                currentRestockRef.child('items').update(restockUpdate)
                    .then(() => {
                        displayToast("Items added/updated in current restock!", 'success');
                        temporarySelectedItems = {}; // Clear temporary selection
                        temporaryNewMasterItems = {}; // Clear temporary new items
                        showScreen('current-restock-screen');
                    })
                    .catch(error => {
                        console.error("Error updating current restock items:", error);
                        displayToast("Failed to update current restock items.", 'danger');
                    });
            }
        })
        .catch(error => {
            console.error("Error saving new master items:", error);
            displayToast("Failed to save new master items.", 'danger');
        });
}


// --- Global Event Listeners (outside functions, attached once) ---

// Listener for input changes on the "Select Items" screen (unselectedItemsList)
// This updates the temporarySelectedItems as amounts are entered.
unselectedItemsList.addEventListener('input', (e) => {
    if (e.target.classList.contains('item-amount-input')) {
        const amountInput = e.target;
        const listItem = amountInput.closest('.item-row');
        const itemId = listItem.getAttribute('data-item-id');
        const amount = parseInt(amountInput.value, 10);

        // Update visual state (selected class)
        if (amount > 0) {
            listItem.classList.add('selected');
        } else {
            listItem.classList.remove('selected');
        }

        // Update temporarySelectedItems
        const itemName = listItem.querySelector('span').textContent; // Get item name from the span
        if (amount > 0) {
            temporarySelectedItems[itemId] = {
                name: itemName,
                amount: amount,
                checked: false // Default to unchecked for new additions
            };
        } else {
            // If amount is 0 or empty, remove from temporarySelectedItems
            delete temporarySelectedItems[itemId];
        }
    }
});

// Listener for newMasterItemModal shown event (to auto-focus an input)
newMasterItemModalElement.addEventListener('shown.bs.modal', function () {
    newMasterItemNameInput.focus();
});


// Initial app load
document.addEventListener('DOMContentLoaded', initializeApp);

