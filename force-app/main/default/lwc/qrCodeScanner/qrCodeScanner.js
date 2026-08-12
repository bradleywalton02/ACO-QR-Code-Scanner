import { LightningElement, wire } from 'lwc';
import { getRecord, getFieldValue } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { getBarcodeScanner } from 'lightning/mobileCapabilities';

import CONTACT_NAME_FIELD from '@salesforce/schema/Contact.Name';
import CLIENTID_FIELD from '@salesforce/schema/Contact.c4g_Client_ID__c';

import createCaresCenterAssistance from '@salesforce/apex/createAssistance.createCaresCenterAssistance';
import updateNorthPoleAssistance from '@salesforce/apex/createAssistance.updateNorthPoleAssistance';
import updateSchoolSuppliesAssistance from '@salesforce/apex/createAssistance.updateSchoolSuppliesAssistance';
import scannerPing from '@salesforce/apex/createAssistance.scannerPing';
import updateSeminarAssistance from '@salesforce/apex/createAssistance.updateSeminarAssistance';
import isContactSuspended from '@salesforce/apex/createAssistance.isContactSuspended';
import createScannedContact from '@salesforce/apex/createAssistance.createScannedContact';

const CARES_CENTER_RECORD_TYPE_ID = '012Nt000000plo5IAA';
const CARES_CENTER_EVENT_TYPE = 'Cares Center';
const FOOD_PANTRY_EVENT_TYPE = 'Food Pantry';

export default class BarcodeScanner extends LightningElement {
    myScanner;

    scannedBarcode = '';
    contact;
    contactName;
    clientid;
    isSuspended = false;

    seminarAssistanceUpdated = false;
    northPoleAssistanceUpdated = false;
    schoolSuppliesAssistanceUpdated = false;

    scanButtonDisabled = false;

    currentMonth = new Date().getMonth() + 1;
    currentYear = new Date().getFullYear();
    holidayActive = this.currentMonth == 11 || this.currentMonth == 12;
    kidsSummerActive = this.currentMonth == 6 || this.currentMonth == 7 || this.currentMonth == 8;
    nameOfCampaign = 'North Pole ' + this.currentYear + ' Sign Ups';
    nameOfCampaignSS = 'School Supplies ' + this.currentYear + ' Sign Ups';

    foodPantryVal = false;
    caresCenterVal = false;
    schoolSuppliesVal = false;
    northPoleVal = false;
    learningAcademyVal = false;


    selectedItemValue;
    seminarType;
    seminarName;

    isProcessingScan = false;
    heartbeatInterval;
    heartbeatInProgress = false;

    get isScanButtonDisabled() {
        return this.scanButtonDisabled || this.isProcessingScan;
    }

    get showSchoolSuppliesProcessing() {
        return this.schoolSuppliesVal && this.isProcessingScan;
    }

    get hasSelectedEvent() {
        return this.foodPantryVal
            || this.caresCenterVal
            || this.schoolSuppliesVal
            || this.northPoleVal
            || this.learningAcademyVal;
    }

    get hasValidLearningAcademyInfo() {
        return this.hasText(this.seminarType) && this.hasText(this.seminarName);
    }

    hasText(value) {
        return typeof value == 'string' ? value.trim().length > 0 : Boolean(value);
    }

    @wire(getRecord, { recordId: '$scannedBarcode', fields: [CONTACT_NAME_FIELD, CLIENTID_FIELD] })
    wiredContact({ error, data }) {
        if (data) {
            this.contact = data;
            this.clientid = getFieldValue(data, CLIENTID_FIELD);
            this.contactName = getFieldValue(data, CONTACT_NAME_FIELD);
        } else if (error && this.scannedBarcode) {
            console.error('Error retrieving contact data: ', error);
        }
    }

    connectedCallback() {
        this.myScanner = getBarcodeScanner();

        if (this.myScanner == null || !this.myScanner.isAvailable()) {
            this.scanButtonDisabled = true;
        }

        this.scannedBarcode = null;

        // Keep the Salesforce/Apex connection warm while this component is open.
        this.startHeartbeat();
    }

    disconnectedCallback() {
        this.stopHeartbeat();
    }

    startHeartbeat() {
        // Prevent accidentally creating more than one timer.
        this.stopHeartbeat();

        this.heartbeatInterval = setInterval(() => {
            this.runHeartbeat();
        }, 10000);
    }

    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }

    async runHeartbeat() {
        // Do not send heartbeat traffic while a QR scan/check-in is happening.
        if (this.isProcessingScan || this.heartbeatInProgress) {
            return;
        }

        this.heartbeatInProgress = true;

        try {
            await scannerPing();
        } catch (error) {
            // A heartbeat failure should never interrupt scanner use.
            console.error('Scanner heartbeat failed:', error);
        } finally {
            this.heartbeatInProgress = false;
        }
    }

    async handleBeginScanClick(event) {
        if (this.isProcessingScan) {
            return;
        }

        if (
            this.learningAcademyVal &&
            (!this.learningAcademySeminarType || !this.learningAcademySeminarName)
        ) {
            this.showToast(
                'Missing Information',
                'Please select a seminar type and enter a seminar name before scanning.',
                'error'
            );
            return;
        }

        if (this.myScanner == null || !this.myScanner.isAvailable()) {
            this.showToast(
                'Barcode Scanner Unavailable',
                'Barcode scanning is not available on this device.',
                'error'
            );
            return;
        }

        this.isProcessingScan = true;

        try {
            // Warm the Salesforce/Apex connection immediately before every scan.
            // This is intentionally awaited so any cold-start delay happens
            // before the client is scanned.
            await scannerPing();

            const results = await this.myScanner.scan({
                barcodeTypes: [this.myScanner.barcodeTypes.QR],
                instructionText: 'Scan a QR Code',
                successText: 'Scanning complete.'
            });

            if (!results || results.length === 0) {
                throw new Error('No QR code result was returned.');
            }

            const scannedContactId = results[0].value;

            try {
                this.myScanner.dismiss();
            } catch (error) {
                console.error('Error dismissing scanner:', error);
            }

            this.scannedBarcode = scannedContactId;
            await this.handleSuccessfulScan();

            this.showToast(
                'Successful Scan',
                'QR Code scanned successfully.',
                'success'
            );
        } catch (error) {
            this.handleScanError(error);
        } finally {
            try {
                this.myScanner.dismiss();
            } catch (error) {
                console.error('Error dismissing scanner:', error);
            }

            this.isProcessingScan = false;
        }
    }

    resetScanState() {
        this.scannedBarcode = '';
        this.northPoleAssistanceUpdated = false;
        this.schoolSuppliesAssistanceUpdated = false;
        this.seminarAssistanceUpdated = false;
        this.isSuspended = false;
        this.locationSuspended = '';
    }

    async handleSuccessfulScan() {
        const actions = [];

        if (this.northPoleVal) {
            actions.push(this.checkInNorthPole());
        }

        if (this.schoolSuppliesVal) {
            actions.push(this.checkInSchoolSupplies());
        }

        if (this.caresCenterVal) {
            this.locationSuspended = CARES_CENTER_EVENT_TYPE;
            actions.push(this.startCaresCenterVisit());
        }

        if (this.foodPantryVal) {
            this.locationSuspended = FOOD_PANTRY_EVENT_TYPE;
            actions.push(this.startFoodPantryVisit());
        }

        if (this.learningAcademyVal) {
            actions.push(this.checkInLearningAcademy());
        }

        await Promise.all(actions);
        await this.checkSuspensionStatus();
    }

    async checkInNorthPole() {
        await updateNorthPoleAssistance({ contactId: this.scannedBarcode });
        this.northPoleAssistanceUpdated = true;
    }

    async checkInSchoolSupplies() {
        await updateSchoolSuppliesAssistance({ contactId: this.scannedBarcode });
        this.schoolSuppliesAssistanceUpdated = true;
    }

    async startCaresCenterVisit() {
        await createScannedContact({
            contactId: this.scannedBarcode,
            eventType: CARES_CENTER_EVENT_TYPE
        });

        await createCaresCenterAssistance({
            contactId: this.scannedBarcode,
            recordTypeId: CARES_CENTER_RECORD_TYPE_ID,
            amountSpent: 0
        });

        await this.refreshCaresPanelScannedContacts();
    }

    async startFoodPantryVisit() {
        await createScannedContact({
            contactId: this.scannedBarcode,
            eventType: FOOD_PANTRY_EVENT_TYPE
        });

        await this.refreshFoodPantryPanelScannedContacts();
    }

    async checkInLearningAcademy() {
        await updateSeminarAssistance({
            contactId: this.scannedBarcode,
            typeOfSeminar: this.seminarType,
            seminarName: this.seminarName
        });
        this.seminarAssistanceUpdated = true;
    }

    async checkSuspensionStatus() {
        if (!this.scannedBarcode || !this.locationSuspended) {
            this.isSuspended = false;
            return;
        }

        try {
            this.isSuspended = await isContactSuspended({
                contactId: this.scannedBarcode,
                location: this.locationSuspended
            });
        } catch (error) {
            this.isSuspended = false;
            console.error('Error checking suspension:', error);
        }
    }

    async refreshCaresPanelScannedContacts() {
        await Promise.resolve();
        const caresPanel = this.template.querySelector('c-cares-center-panel');
        if (caresPanel) {
            await caresPanel.refreshScannedContactList();
        }
    }

    async refreshFoodPantryPanelScannedContacts() {
        await Promise.resolve();
        const foodPanel = this.template.querySelector('c-food-pantry-panel');
        if (foodPanel) {
            await foodPanel.refreshScannedContactList();
        }
    }

    handleScanError(error) {
        console.error(error);

        if (
            error?.code == 'userDismissedScanner' ||
            error?.code == 'USER_DISMISSED_SCANNER'
        ) {
            this.showToast(
                'Scanning Cancelled',
                'You cancelled the scanning session.',
                'info',
                'sticky'
            );
            return;
        }

        this.showToast(
            'QR Code Scanner Error',
            `There was a problem scanning the QR code: ${this.reduceError(error)}`,
            'error',
            'sticky'
        );
    }

    handleLearningAcademySeminarChange(event) {
        this.seminarType = event.detail.seminarType;
        this.seminarName = event.detail.seminarName;
    }

    handleOnselect(event) {
        this.selectedItemValue = event.detail.value;

        this.foodPantryVal = this.selectedItemValue == 'foodPantry';
        this.northPoleVal = this.selectedItemValue == 'northPole';
        this.schoolSuppliesVal = this.selectedItemValue == 'schoolSupplies';
        this.caresCenterVal = this.selectedItemValue == 'caresCenter';
        this.learningAcademyVal = this.selectedItemValue == 'learningAcademy';

        this.scannedBarcode = null;
        this.contactName = null;
        this.clientid = null;
        this.isSuspended = false;
    }


    async handleCaresContactChange(event) {
        this.scannedBarcode = event.detail.contactId;
        this.contactName = event.detail.contactName;
        this.locationSuspended = CARES_CENTER_EVENT_TYPE;
        await this.checkSuspensionStatus();
    }

    async handleFoodPantryContactChange(event) {
        this.scannedBarcode = event.detail.contactId;
        this.contactName = event.detail.contactName;
        this.locationSuspended = FOOD_PANTRY_EVENT_TYPE;
        await this.checkSuspensionStatus();
    }

    showToast(title, message, variant = 'info', mode = 'dismissable') {
        this.dispatchEvent(
            new ShowToastEvent({
                title,
                message,
                variant,
                mode
            })
        );
    }

    reduceError(error) {
        if (!error) {
            return 'Unknown error';
        }

        if (Array.isArray(error.body)) {
            return error.body.map(e => e.message).join(', ');
        }

        if (typeof error.body?.message == 'string') {
            return error.body.message;
        }

        if (typeof error.message == 'string') {
            return error.message;
        }

        return JSON.stringify(error);
    }
}