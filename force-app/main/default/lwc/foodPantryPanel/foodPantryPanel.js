import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';


import createFoodAssistance from '@salesforce/apex/createAssistance.createFoodAssistance';
import getLastAssistanceDate from '@salesforce/apex/createAssistance.getLastAssistanceDate';
import getTotalNumberInHousehold from '@salesforce/apex/createAssistance.getTotalNumberInHousehold';
import getNumberKidsForSummerFood from '@salesforce/apex/createAssistance.getNumberKidsForSummerFood';
import getScannedContacts from '@salesforce/apex/createAssistance.getScannedContacts';
import getScannedContactAppointmentEndTimes from '@salesforce/apex/createAssistance.getScannedContactAppointmentEndTimes';
import deleteScannedContact from '@salesforce/apex/createAssistance.deleteScannedContact';

const FOOD_PANTRY_RECORD_TYPE_ID = '01239000000EG3lAAG';
const HOLIDAY_FOOD_RECORD_TYPE_ID = '0124z000000Q9xaAAC';
const SUMMER_FOOD_RECORD_TYPE_ID = '0124z000000JQpFAAW';
const FOOD_PANTRY_EVENT_TYPE = 'Food Pantry';

export default class FoodPantryPanel extends LightningElement {
    activeContactId;
    activeContactName;

    @api holidayActive = false;
    @api kidsSummerActive = false;
    @api appointmentBlocked = false;

    @api
    get contactId() {
        return this.activeContactId;
    }
    set contactId(value) {
        this.activeContactId = value;
        this.resetStateForContact();
    }

    @api
    get contactName() {
        return this.activeContactName;
    }
    set contactName(value) {
        this.activeContactName = value;
    }

    poundsValue = '';
    foodPantryAssistanceCreated = false;
    holidayFoodAssistanceCreated = false;
    summerFoodAssistanceCreated = false;
    isFoodPanelLocked = false;
    suppressEligibilityWarning = false;

    foodPantryDateData = [];

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: FOOD_PANTRY_RECORD_TYPE_ID })
    wiredFoodPantryDate(result) {
        this.foodPantryDateResult = result;

        if (result.data) {
            this.foodPantryDateData = result.data;
        } else if (result.error && this.activeContactId) {
            this.showToast('Food Pantry Visit Error', this.reduceError(result.error), 'error');
        }
    }

    @wire(getTotalNumberInHousehold, { contactId: '$activeContactId' })
    totalNumberInHouseholdResult;

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: HOLIDAY_FOOD_RECORD_TYPE_ID })
    holidayFoodDateResult;

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: SUMMER_FOOD_RECORD_TYPE_ID })
    summerFoodDateResult;

    @wire(getNumberKidsForSummerFood, { contactId: '$activeContactId' })
    numberKidsSummerFoodResult;

    @wire(getScannedContacts, { eventType: FOOD_PANTRY_EVENT_TYPE })
    wiredScannedContactsFoodResult;

    @wire(getScannedContactAppointmentEndTimes, { eventType: FOOD_PANTRY_EVENT_TYPE })
    wiredFoodAppointmentEndTimesResult;

    get foodAppointmentEndTimes() {
        return this.wiredFoodAppointmentEndTimesResult?.data || {};
    }

    get foodScannedContacts() {
        return this.wiredScannedContactsFoodResult?.data || [];
    }

    get foodPantryVisit() {
        return this.foodPantryDateData?.[0] || null;
    }

    get foodPantryLastDate() {
        return this.foodPantryVisit?.Date_of_Assistance__c || null;
    }

    get foodNotEligible() {
        return !this.suppressEligibilityWarning
            && this.foodPantryVisit?.Eligible_for_Food_Pantry_Shopping__c === 'No';
    }

    get foodWasNoShow() {
        return Boolean(this.foodPantryVisit?.No_Show__c);
    }

    get foodVisitSummaryClass() {
        return this.foodWasNoShow
            ? 'visit-summary-grid'
            : 'visit-summary-grid visit-summary-grid-single';
    }

    get householdSize() {
        return this.totalNumberInHouseholdResult?.data?.[0]?.Total_Number_in_Household__c ?? '—';
    }

    get holidayLastDate() {
        return this.holidayFoodDateResult?.data?.[0]?.Date_of_Assistance__c || null;
    }

    get summerLastDate() {
        return this.summerFoodDateResult?.data?.[0]?.Date_of_Assistance__c || null;
    }

    get summerKids() {
        return this.numberKidsSummerFoodResult?.data?.[0]?.Children_in_Your_Home_0_17__c ?? '—';
    }

    get hasFoodScannedContacts() {
        return this.foodScannedContacts.length > 0;
    }

    get foodScannedContactCount() {
        return this.foodScannedContacts.length;
    }

    get foodScannedContactsDisplay() {
        return this.foodScannedContacts.map(contact => ({
            ...contact,
            appointmentEndTime: this.foodAppointmentEndTimes?.[contact.Contact_ID__c] || null,
            className: contact.Contact_ID__c === this.activeContactId
                ? 'contact-button contact-button-active'
                : 'contact-button'
        }));
    }


    get controlsDisabled() {
        return this.isFoodPanelLocked || this.appointmentBlocked;
    }

    get contactSwitchDisabled() {
        return this.isFoodPanelLocked;
    }

    get removeContactDisabled() {
        return this.controlsDisabled || !this.activeContactId;
    }

    resetStateForContact() {
        this.poundsValue = '';
        this.foodPantryAssistanceCreated = false;
        this.holidayFoodAssistanceCreated = false;
        this.summerFoodAssistanceCreated = false;
        this.isFoodPanelLocked = false;
        this.suppressEligibilityWarning = false;
    }

    handlePounds(event) {
        if (this.controlsDisabled) {
            return;
        }

        this.poundsValue = event.detail.value;
    }

    async handleCreateFoodPantryAssistance() {
        const checkoutContactId = this.activeContactId;
        const checkoutPounds = Number(this.poundsValue);
        this.isFoodPanelLocked = true;

        try {
            if (!checkoutContactId) {
                throw new Error('No Food Pantry contact is currently selected.');
            }

            if (checkoutPounds <= 0) {
                this.showToast('Validation Error', 'Pounds value cannot be zero or negative.', 'error');
                return;
            }

            await createFoodAssistance({
                contactId: checkoutContactId,
                recordTypeId: FOOD_PANTRY_RECORD_TYPE_ID,
                typeOfAssistance: 'Food Pantry',
                pounds: checkoutPounds
            });

            // The new Assistance can immediately evaluate as ineligible for the
            // next visit. Do not show that post-checkout state as a warning for
            // the visit staff just successfully completed.
            this.suppressEligibilityWarning = true;

            await this.deleteScannedContactForContact(checkoutContactId, false);
            await this.refreshFoodData();

            this.foodPantryAssistanceCreated = true;
            this.showToast('Assistance Created', 'Food Pantry Assistance created successfully.', 'success');
        } catch (error) {
            this.showToast('Creating Assistance Failed', `Failed to create assistance: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isFoodPanelLocked = false;
        }
    }

    async handleCreateHolidayFoodAssistance() {
        const checkoutContactId = this.activeContactId;
        this.isFoodPanelLocked = true;

        try {
            if (!checkoutContactId) {
                throw new Error('No Food Pantry contact is currently selected.');
            }

            await createFoodAssistance({
                contactId: checkoutContactId,
                recordTypeId: HOLIDAY_FOOD_RECORD_TYPE_ID,
                typeOfAssistance: 'Holiday Food',
                pounds: 1
            });
            this.holidayFoodAssistanceCreated = true;
            this.showToast('Assistance Created', 'Holiday Food Assistance created successfully.', 'success');
        } catch (error) {
            this.showToast('Holiday Food Error', `Failed to create assistance: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isFoodPanelLocked = false;
        }
    }

    async handleCreateSummerFoodAssistance() {
        const checkoutContactId = this.activeContactId;
        this.isFoodPanelLocked = true;

        try {
            if (!checkoutContactId) {
                throw new Error('No Food Pantry contact is currently selected.');
            }

            await createFoodAssistance({
                contactId: checkoutContactId,
                recordTypeId: SUMMER_FOOD_RECORD_TYPE_ID,
                typeOfAssistance: 'Summer Food',
                pounds: 1
            });
            this.summerFoodAssistanceCreated = true;
            this.showToast('Assistance Created', 'Summer Food Assistance created successfully.', 'success');
        } catch (error) {
            this.showToast('Summer Food Error', `Failed to create assistance: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isFoodPanelLocked = false;
        }
    }

    async handleRefreshFood() {
        if (this.controlsDisabled) {
            return;
        }

        this.isFoodPanelLocked = true;

        try {
            await this.refreshFoodData();
            this.showToast('Refreshed', 'Food Pantry data refreshed.', 'success');
        } finally {
            this.isFoodPanelLocked = false;
        }
    }

    @api
    async refreshScannedContactList() {
        try {
            const refreshes = [];
            if (this.wiredScannedContactsFoodResult) {
                refreshes.push(refreshApex(this.wiredScannedContactsFoodResult));
            }
            if (this.wiredFoodAppointmentEndTimesResult) {
                refreshes.push(refreshApex(this.wiredFoodAppointmentEndTimesResult));
            }
            await Promise.all(refreshes);
        } catch (error) {
            console.error('Error refreshing Food Pantry scanned contact list:', error);
        }
    }

    async refreshFoodData() {
        const refreshes = [];

        if (this.foodPantryDateResult) refreshes.push(refreshApex(this.foodPantryDateResult));
        if (this.totalNumberInHouseholdResult) refreshes.push(refreshApex(this.totalNumberInHouseholdResult));
        if (this.foodNoShowStatusResult) refreshes.push(refreshApex(this.foodNoShowStatusResult));
        if (this.holidayFoodDateResult) refreshes.push(refreshApex(this.holidayFoodDateResult));
        if (this.summerFoodDateResult) refreshes.push(refreshApex(this.summerFoodDateResult));
        if (this.numberKidsSummerFoodResult) refreshes.push(refreshApex(this.numberKidsSummerFoodResult));
        if (this.wiredScannedContactsFoodResult) refreshes.push(refreshApex(this.wiredScannedContactsFoodResult));
        if (this.wiredFoodAppointmentEndTimesResult) refreshes.push(refreshApex(this.wiredFoodAppointmentEndTimesResult));

        const counter = this.template.querySelector('c-scanner-checkout-counters');
        if (counter) refreshes.push(counter.refreshCounts());

        await Promise.all(refreshes);
    }

    async handleSwitchContactFood(event) {
        if (this.contactSwitchDisabled) {
            return;
        }

        const contactId = event.currentTarget.dataset.id;
        const contact = this.foodScannedContacts.find(item => item.Contact_ID__c == contactId);

        if (!contact) {
            return;
        }

        this.activeContactId = contact.Contact_ID__c;
        this.activeContactName = contact.Contact_Name__c;
        this.resetStateForContact();

        this.dispatchEvent(new CustomEvent('contactchange', {
            detail: {
                contactId: this.activeContactId,
                contactName: this.activeContactName
            }
        }));
    }

    async handleFoodPantryDeleteScan() {
        if (this.controlsDisabled) {
            return;
        }

        const contactId = this.activeContactId;
        this.isFoodPanelLocked = true;

        try {
            await this.deleteScannedContactForContact(contactId, true);
            await this.refreshFoodData();
            this.showToast('Removed', 'Contact removed from Food Pantry list.', 'success');
        } catch (error) {
            this.showToast('Delete Failed', `Could not remove contact from the scanned list: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isFoodPanelLocked = false;
        }
    }

    async deleteScannedContactForContact(contactId, showErrorIfMissing) {
        if (!contactId) {
            if (showErrorIfMissing) {
                throw new Error('No Food Pantry contact is currently selected.');
            }
            return;
        }

        await deleteScannedContact({
            contactId,
            eventType: FOOD_PANTRY_EVENT_TYPE
        });
    }

    showToast(title, message, variant = 'info') {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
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