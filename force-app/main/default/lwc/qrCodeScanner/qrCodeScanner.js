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
import getCurrentMonthAppointmentStatus from '@salesforce/apex/createAssistance.getCurrentMonthAppointmentStatus';
import createOrUpdateWalkInAppointment from '@salesforce/apex/createAssistance.createOrUpdateWalkInAppointment';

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

    appointmentStatus;
    appointmentLoading = false;
    appointmentLookupFailed = false;
    awaitingAppointmentOverride = false;
    isOverridingAppointment = false;
    appointmentAdmissionApproved = false;
    selectedFromActiveShopper = false;

    get isScanButtonDisabled() {
        return this.scanButtonDisabled || this.isProcessingScan || this.isOverridingAppointment;
    }

    get showSchoolSuppliesProcessing() {
        return this.schoolSuppliesVal && this.isProcessingScan;
    }

    get serviceOptions() {
        return [
            { label: 'Food Pantry', value: 'foodPantry' },
            { label: 'Cares Center', value: 'caresCenter' },
            { label: 'School Supplies', value: 'schoolSupplies' },
            { label: 'North Pole', value: 'northPole' },
            { label: 'WIP - Learning Academy', value: 'learningAcademy' }
        ];
    }

    get hasScannedClient() {
        return Boolean(this.scannedBarcode);
    }

    get clientDisplayId() {
        return this.clientid || '—';
    }

    get appointmentLocation() {
        if (this.foodPantryVal) return 'Food Pantry';
        if (this.caresCenterVal) return 'Cares Center';
        if (this.schoolSuppliesVal) return 'School Supplies';
        if (this.northPoleVal) return 'North Pole';
        return null;
    }

    get appointmentReviewRequired() {
        return Boolean(this.appointmentLocation);
    }

    get showAppointmentSection() {
        return Boolean(this.scannedBarcode && this.appointmentLocation);
    }

    get hasCurrentMonthAppointment() {
        return Boolean(this.appointmentStatus?.appointmentId);
    }

    // North Pole requires an Accepted appointment, but not a specific arrival time.
    isAppointmentAcceptable(status) {
        return this.northPoleVal ? Boolean(status?.appointmentId) : Boolean(status?.isOnTime);
    }

    get appointmentAdmissionIsApproved() {
        return Boolean(
            this.appointmentAdmissionApproved
            || this.isAppointmentAcceptable(this.appointmentStatus)
            || this.appointmentStatus?.wasOverridden
        );
    }

    get appointmentControlsBlocked() {
        if (!this.scannedBarcode || !this.appointmentReviewRequired) {
            return false;
        }

        if (this.isOverridingAppointment) {
            return true;
        }

        if (this.appointmentAdmissionIsApproved) {
            return false;
        }

        return this.appointmentLoading || this.awaitingAppointmentOverride;
    }

    get appointmentDateTimeClass() {
        return this.appointmentAdmissionIsApproved
            ? 'appointment-date-time appointment-date-time-valid'
            : 'appointment-date-time appointment-date-time-invalid';
    }

    get appointmentCardClass() {
        if (this.appointmentLoading) return 'appointment-card';
        return this.appointmentAdmissionIsApproved
            ? 'appointment-card appointment-card-valid'
            : 'appointment-card appointment-card-invalid';
    }

    get appointmentStatusLabel() {
        if (this.appointmentLoading) return 'Checking appointment';
        if (this.appointmentStatus?.wasOverridden) return 'Staff override approved';
        if (this.northPoleVal && this.hasCurrentMonthAppointment) return 'Appointment information';
        if (this.selectedFromActiveShopper) return 'Client is already checked in';
        if (this.appointmentStatus?.isOnTime) return 'Client is within the arrival window';
        if (this.appointmentAdmissionApproved) return 'Client is already checked in';
        return 'Staff review required';
    }

    get appointmentStatusPillClass() {
        if (this.appointmentLoading) return 'status-pill status-pill-neutral';
        return this.appointmentAdmissionIsApproved
            ? 'status-pill status-pill-valid'
            : 'status-pill status-pill-invalid';
    }

    get appointmentStatusPillLabel() {
        if (this.appointmentLoading) return 'CHECKING';
        if (this.appointmentStatus?.wasOverridden) return 'OVERRIDE';
        if (this.northPoleVal && this.hasCurrentMonthAppointment) return 'INFO';
        if (this.selectedFromActiveShopper) return 'CHECKED IN';
        if (this.appointmentStatus?.isOnTime) return 'ON TIME';
        if (this.appointmentAdmissionApproved) return 'CHECKED IN';
        return 'REVIEW';
    }

    get appointmentEmptyClass() {
        return 'appointment-date-time appointment-date-time-invalid';
    }

    get appointmentEmptyLabel() {
        return this.northPoleVal && this.appointmentLookupFailed
            ? 'Appointment details unavailable'
            : 'No appointment this month';
    }

    get appointmentReason() {
        if (this.northPoleVal && this.appointmentLookupFailed) {
            return 'Could not verify the appointment. Please scan again.';
        }

        if (this.northPoleVal && this.hasCurrentMonthAppointment && !this.appointmentStatus?.wasOverridden) return '';

        if (this.selectedFromActiveShopper) {
            return 'Client is already checked in and can continue shopping.';
        }

        if (this.appointmentAdmissionApproved && !this.appointmentStatus?.isOnTime && !this.appointmentStatus?.wasOverridden) {
            return 'Client is already checked in and can continue shopping.';
        }

        return this.appointmentStatus?.reason || '';
    }

    get showAppointmentOverrideButton() {
        return this.appointmentReviewRequired && this.awaitingAppointmentOverride && !this.isAppointmentAcceptable(this.appointmentStatus);
    }

    get appointmentOverrideButtonDisabled() {
        return this.isProcessingScan || this.isOverridingAppointment;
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

            this.resetAppointmentState();
            this.scannedBarcode = scannedContactId;
            const checkInCompleted = await this.handleSuccessfulScan();

            if (checkInCompleted) {
                this.showToast(
                    'Successful Scan',
                    'QR Code scanned and checked in successfully.',
                    'success'
                );
            }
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
        this.resetAppointmentState();
    }

    resetAppointmentState() {
        // Never show the previous North Pole client as checked in.
        this.northPoleAssistanceUpdated = false;
        this.appointmentStatus = null;
        this.appointmentLoading = false;
        this.appointmentLookupFailed = false;
        this.awaitingAppointmentOverride = false;
        this.isOverridingAppointment = false;
        this.appointmentAdmissionApproved = false;
        this.selectedFromActiveShopper = false;
    }

    async loadAppointmentStatus() {
        if (!this.scannedBarcode || !this.appointmentLocation) {
            this.appointmentStatus = null;
            return null;
        }

        this.appointmentLoading = true;

        try {
            const result = await getCurrentMonthAppointmentStatus({
                contactId: this.scannedBarcode,
                location: this.appointmentLocation
            });

            this.appointmentStatus = result;
            return result;
        } finally {
            this.appointmentLoading = false;
        }
    }

    async handleSuccessfulScan(skipAppointmentCheck = false) {
        if (this.caresCenterVal) {
            this.locationSuspended = CARES_CENTER_EVENT_TYPE;
        } else if (this.foodPantryVal) {
            this.locationSuspended = FOOD_PANTRY_EVENT_TYPE;
        } else {
            this.locationSuspended = '';
        }

        if (this.appointmentLocation && !skipAppointmentCheck) {
            let appointmentResult;

            if (this.northPoleVal) {
                // A lookup failure is not proof that no appointment exists.
                // Stop check-in and let staff rescan rather than creating a CMA.
                try {
                    appointmentResult = await this.loadAppointmentStatus();
                } catch (error) {
                    this.appointmentStatus = null;
                    this.appointmentLookupFailed = true;
                    throw error;
                }
            } else {
                appointmentResult = await this.loadAppointmentStatus();
            }

            if (this.appointmentReviewRequired && !this.isAppointmentAcceptable(appointmentResult)) {
                this.appointmentAdmissionApproved = false;
                this.selectedFromActiveShopper = false;
                this.awaitingAppointmentOverride = true;
                await this.checkSuspensionStatus();
                return false;
            }

            this.appointmentAdmissionApproved = true;
            this.selectedFromActiveShopper = false;
            this.awaitingAppointmentOverride = false;
        }

        const actions = [];

        if (this.northPoleVal) {
            actions.push(this.checkInNorthPole());
        }

        if (this.schoolSuppliesVal) {
            actions.push(this.checkInSchoolSupplies());
        }

        if (this.caresCenterVal) {
            actions.push(this.startCaresCenterVisit());
        }

        if (this.foodPantryVal) {
            actions.push(this.startFoodPantryVisit());
        }

        if (this.learningAcademyVal) {
            actions.push(this.checkInLearningAcademy());
        }

        await Promise.all(actions);
        await this.checkSuspensionStatus();
        return true;
    }

    async handleAppointmentOverride() {
        if (
            !this.scannedBarcode ||
            !this.appointmentReviewRequired ||
            (this.northPoleVal && !this.showAppointmentOverrideButton) ||
            this.isOverridingAppointment
        ) {
            return;
        }

        this.isOverridingAppointment = true;

        try {
            const result = await createOrUpdateWalkInAppointment({
                contactId: this.scannedBarcode,
                location: this.appointmentLocation
            });

            this.appointmentStatus = result;
            this.appointmentAdmissionApproved = true;
            this.selectedFromActiveShopper = false;
            this.awaitingAppointmentOverride = false;

            await this.handleSuccessfulScan(true);

            this.showToast(
                'Override Approved',
                'Override approved. The client was checked in.',
                'success'
            );
        } catch (error) {
            this.showToast(
                'Appointment Override Failed',
                this.reduceError(error),
                'error',
                'sticky'
            );
        } finally {
            this.isOverridingAppointment = false;
        }
    }

    async checkInNorthPole() {
        await updateNorthPoleAssistance({ contactId: this.scannedBarcode });
        this.northPoleAssistanceUpdated = true;

        await Promise.resolve();
        const panel = this.template.querySelector('c-north-pole-panel');
        if (panel?.refreshNorthPoleData) {
            await panel.refreshNorthPoleData();
        }
    }

    async checkInSchoolSupplies() {
        await updateSchoolSuppliesAssistance({ contactId: this.scannedBarcode });
        this.schoolSuppliesAssistanceUpdated = true;

        await Promise.resolve();
        const panel = this.template.querySelector('c-school-supplies-panel');
        if (panel?.refreshSchoolSuppliesData) {
            await panel.refreshSchoolSuppliesData();
        }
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

        await Promise.resolve();
        const panel = this.template.querySelector('c-learning-academy-panel');
        if (panel?.refreshCheckoutCounts) {
            await panel.refreshCheckoutCounts();
        }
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
        this.locationSuspended = '';
        this.resetAppointmentState();
    }


    async handleCaresContactChange(event) {
        this.scannedBarcode = event.detail.contactId;
        this.contactName = event.detail.contactName;
        this.locationSuspended = CARES_CENTER_EVENT_TYPE;
        this.awaitingAppointmentOverride = false;
        this.appointmentAdmissionApproved = true;
        this.selectedFromActiveShopper = true;

        try {
            await Promise.all([
                this.checkSuspensionStatus(),
                this.loadAppointmentStatus()
            ]);
        } catch (error) {
            console.error('Error refreshing Cares Center contact status:', error);
        }
    }

    async handleFoodPantryContactChange(event) {
        this.scannedBarcode = event.detail.contactId;
        this.contactName = event.detail.contactName;
        this.locationSuspended = FOOD_PANTRY_EVENT_TYPE;
        this.awaitingAppointmentOverride = false;
        this.appointmentAdmissionApproved = true;
        this.selectedFromActiveShopper = true;

        try {
            await Promise.all([
                this.checkSuspensionStatus(),
                this.loadAppointmentStatus()
            ]);
        } catch (error) {
            console.error('Error refreshing Food Pantry contact status:', error);
        }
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