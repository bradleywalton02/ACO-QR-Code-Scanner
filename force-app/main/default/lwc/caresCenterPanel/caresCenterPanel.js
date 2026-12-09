import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';


import completeCaresCenterAssistance from '@salesforce/apex/createAssistance.completeCaresCenterAssistance';
import createCaresCenterItem from '@salesforce/apex/createAssistance.createCaresCenterItem';
import getLastAssistanceDate from '@salesforce/apex/createAssistance.getLastAssistanceDate';
import getTotalNumberInHousehold from '@salesforce/apex/createAssistance.getTotalNumberInHousehold';
import getNumberKidsForSummerFood from '@salesforce/apex/createAssistance.getNumberKidsForSummerFood';
import getLaundryDetergent from '@salesforce/apex/createAssistance.getLaundryDetergent';
import getPaperTowel from '@salesforce/apex/createAssistance.getPaperTowel';
import getToiletPaper from '@salesforce/apex/createAssistance.getToiletPaper';
import getCaresCardBalance from '@salesforce/apex/createAssistance.getCaresCardBalance';
import updateCaresCardBalance from '@salesforce/apex/createAssistance.updateCaresCardBalance';
import getScannedContacts from '@salesforce/apex/createAssistance.getScannedContacts';
import getScannedContactAppointmentEndTimes from '@salesforce/apex/createAssistance.getScannedContactAppointmentEndTimes';
import deleteScannedContact from '@salesforce/apex/createAssistance.deleteScannedContact';

const CARES_CENTER_RECORD_TYPE_ID = '012Nt000000plo5IAA';
const CARES_CENTER_EVENT_TYPE = 'Cares Center';

export default class CaresCenterPanel extends LightningElement {
    activeContactId;
    activeContactName;

    @api appointmentBlocked = false;
    @api admissionApproved = false;

    @api
    get contactId() {
        return this.activeContactId;
    }
    set contactId(value) {
        this.activeContactId = value;
        this.resetTransactionState();
    }

    @api
    get contactName() {
        return this.activeContactName;
    }
    set contactName(value) {
        this.activeContactName = value;
    }

    totalAmount = 0;
    selectedRowsByItem = {};
    caresCenterCheckedOut = false;
    isCompleteTransactionButtonDisabled = false;
    isCaresPanelLocked = false;
    suppressEligibilityWarning = false;

    caresCenterData = [];
    laundryDetergentData = [];
    paperTowelData = [];
    toiletPaperData = [];

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: CARES_CENTER_RECORD_TYPE_ID })
    wiredCaresCenterDate(result) {
        this.caresCenterDateResult = result;

        if (result.data) {
            this.caresCenterData = result.data;
        } else if (result.error && this.activeContactId) {
            this.showToast('Cares Visit Error', this.reduceError(result.error), 'error');
        }
    }

    @wire(getTotalNumberInHousehold, { contactId: '$activeContactId' })
    totalNumberInHouseholdResult;

    @wire(getNumberKidsForSummerFood, { contactId: '$activeContactId' })
    numberKidsResult;

    @wire(getLaundryDetergent, { contactId: '$activeContactId' })
    wiredLaundryDetergent(result) {
        this.laundryDetergentResult = result;
        const { error, data } = result;

        if (data) {
            this.laundryDetergentData = this.formatItemRows(data, 'Laundry Detergent', 'placeholder-laundry-detergent');
        } else if (error && this.activeContactId) {
            this.showToast('Laundry Detergent Error', this.reduceError(error), 'error');
        }
    }

    @wire(getPaperTowel, { contactId: '$activeContactId' })
    wiredPaperTowel(result) {
        this.paperTowelResult = result;
        const { error, data } = result;

        if (data) {
            this.paperTowelData = this.formatItemRows(data, 'Paper Towel', 'placeholder-paper-towel');
        } else if (error && this.activeContactId) {
            this.showToast('Paper Towel Error', this.reduceError(error), 'error');
        }
    }

    @wire(getToiletPaper, { contactId: '$activeContactId' })
    wiredToiletPaper(result) {
        this.toiletPaperResult = result;
        const { error, data } = result;

        if (data) {
            this.toiletPaperData = this.formatItemRows(data, 'Toilet Paper', 'placeholder-toilet-paper');
        } else if (error && this.activeContactId) {
            this.showToast('Toilet Paper Error', this.reduceError(error), 'error');
        }
    }

    @wire(getCaresCardBalance, { contactId: '$activeContactId' })
    caresCardBalanceResult;

    @wire(getScannedContacts, { eventType: CARES_CENTER_EVENT_TYPE })
    wiredScannedContactsCaresResult;

    @wire(getScannedContactAppointmentEndTimes, { eventType: CARES_CENTER_EVENT_TYPE })
    wiredCaresAppointmentEndTimesResult;

    get caresAppointmentEndTimes() {
        return this.wiredCaresAppointmentEndTimesResult?.data || {};
    }

    get caresScannedContacts() {
        return this.wiredScannedContactsCaresResult?.data || [];
    }

    get caresVisit() {
        return this.caresCenterData?.[0] || null;
    }

    get caresLastVisitDate() {
        return this.caresVisit?.Date_of_Assistance__c || null;
    }

    get caresNotEligible() {
        return !this.suppressEligibilityWarning
            && !this.admissionApproved
            && this.caresVisit?.Eligible_for_Food_Pantry_Shopping__c === 'No';
    }

    get caresWasNoShow() {
        return Boolean(this.caresVisit?.No_Show__c);
    }

    get caresVisitSummaryClass() {
        return this.caresWasNoShow
            ? 'visit-summary-grid'
            : 'visit-summary-grid visit-summary-grid-single';
    }

    get householdSize() {
        return this.totalNumberInHouseholdResult?.data?.[0]?.Total_Number_in_Household__c ?? '—';
    }

    get numberKids() {
        return this.numberKidsResult?.data?.[0]?.Children_in_Your_Home_0_17__c ?? '—';
    }

    get caresCardBalance() {
        return this.caresCardBalanceResult?.data?.[0]?.ACO_Cares_Card__c ?? 0;
    }

    get careItems() {
        return [
            this.buildCareItem('Laundry Detergent', this.laundryDetergentData),
            this.buildCareItem('Paper Towel', this.paperTowelData),
            this.buildCareItem('Toilet Paper', this.toiletPaperData)
        ];
    }

    buildCareItem(name, data) {
        const row = data?.[0] || { Name: name };
        const eligibility = row.Eligible_for_Item__c || '—';
        const checked = Boolean(this.selectedRowsByItem[name]?.length);

        let eligibilityClass = 'eligibility-neutral';
        if (eligibility === 'Yes') eligibilityClass = 'eligibility-success';
        if (eligibility === 'No') eligibilityClass = 'eligibility-danger';

        return {
            name,
            lastDate: row.Date_Item_was_Received__c || null,
            eligibility,
            eligibilityClass,
            checked,
            cardClass: checked ? 'item-card item-card-selected' : 'item-card'
        };
    }

    get hasCaresScannedContacts() {
        return this.caresScannedContacts.length > 0;
    }

    get caresScannedContactCount() {
        return this.caresScannedContacts.length;
    }

    get caresScannedContactsDisplay() {
        return this.caresScannedContacts.map(contact => ({
            ...contact,
            appointmentEndTime: this.caresAppointmentEndTimes?.[contact.Contact_ID__c] || null,
            className: contact.Contact_ID__c === this.activeContactId
                ? 'contact-button contact-button-active'
                : 'contact-button'
        }));
    }

    get controlsDisabled() {
        return this.isCaresPanelLocked || this.appointmentBlocked;
    }

    get completeTransactionDisabled() {
        return this.isCompleteTransactionButtonDisabled || this.controlsDisabled || !this.activeContactId;
    }

    get contactSwitchDisabled() {
        return this.isCaresPanelLocked;
    }

    get removeContactDisabled() {
        return this.controlsDisabled || !this.activeContactId;
    }

    get formattedTotalAmount() {
        return this.totalAmount.toFixed(2);
    }

    get selectedRows() {
        return Object.values(this.selectedRowsByItem).flat();
    }

    formatItemRows(data, itemName, placeholderPrefix) {
        if (!data || data.length === 0) {
            return [{
                Id: `${placeholderPrefix}-${this.activeContactId || 'none'}`,
                Name: itemName,
                Date_Item_was_Received__c: null,
                Eligible_for_Item__c: null
            }];
        }

        return data;
    }

    resetTransactionState() {
        this.totalAmount = 0;
        this.selectedRowsByItem = {};
        this.caresCenterCheckedOut = false;
        this.isCompleteTransactionButtonDisabled = false;
        this.isCaresPanelLocked = false;
        this.suppressEligibilityWarning = false;
    }

    handleItemToggle(event) {
        if (this.controlsDisabled) {
            return;
        }

        const itemName = event.currentTarget.dataset.item;
        const row = this.getCaresItemRow(itemName);

        this.selectedRowsByItem = {
            ...this.selectedRowsByItem,
            [itemName]: event.currentTarget.checked && row ? [row] : []
        };
    }

    getCaresItemRow(itemName) {
        if (itemName === 'Laundry Detergent') return this.laundryDetergentData?.[0] || null;
        if (itemName === 'Paper Towel') return this.paperTowelData?.[0] || null;
        if (itemName === 'Toilet Paper') return this.toiletPaperData?.[0] || null;
        return null;
    }

    async handleCaresCenterCheckOut() {
        const checkoutContactId = this.activeContactId;
        const checkoutTotalAmount = this.totalAmount;
        const selectedRows = [...this.selectedRows];

        this.isCompleteTransactionButtonDisabled = true;
        this.isCaresPanelLocked = true;

        try {
            if (!checkoutContactId) {
                throw new Error('No Cares Center contact is currently selected.');
            }

            for (const row of selectedRows) {
                if (row.Name === 'Laundry Detergent' || row.Name === 'Paper Towel' || row.Name === 'Toilet Paper') {
                    await createCaresCenterItem({
                        contactId: checkoutContactId,
                        itemName: row.Name
                    });
                }
            }

            await updateCaresCardBalance({
                contactId: checkoutContactId,
                amount: checkoutTotalAmount
            });

            await completeCaresCenterAssistance({
                contactId: checkoutContactId,
                recordTypeId: CARES_CENTER_RECORD_TYPE_ID,
                amountSpent: checkoutTotalAmount
            });

            // Keep the just-completed visit from turning into an immediate
            // "Not Eligible" warning for the next visit.
            this.suppressEligibilityWarning = true;

            await this.deleteScannedContactForContact(checkoutContactId, false);
            await this.refreshCaresData();

            this.caresCenterCheckedOut = true;
            this.showToast('Transaction Completed', 'Cares Center transaction completed successfully.', 'success');
        } catch (error) {
            this.isCompleteTransactionButtonDisabled = false;
            this.showToast('Cares Center Error', `Cares Center transaction could not be completed: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isCaresPanelLocked = false;
        }
    }

    handleKeyUpAdd(event) {
        if (this.controlsDisabled) {
            return;
        }

        if (event.keyCode === 13) {
            this.handleAddToTotal(event);
            event.target.blur();
        }
    }

    handleKeyUpSubtract(event) {
        if (this.controlsDisabled) {
            return;
        }

        if (event.keyCode === 13) {
            this.handleSubtractFromTotal(event);
            event.target.blur();
        }
    }

    handleAddToTotal(event) {
        if (this.controlsDisabled) {
            return;
        }

        const value = parseFloat(event.target.value);

        if (!isNaN(value)) {
            this.totalAmount += value;
        }

        event.target.value = '';
    }

    handleSubtractFromTotal(event) {
        if (this.controlsDisabled) {
            return;
        }

        const value = parseFloat(event.target.value);

        if (!isNaN(value)) {
            this.totalAmount -= value;
        }

        event.target.value = '';
    }

    handleResetTotalAmount() {
        if (this.controlsDisabled) {
            return;
        }

        this.totalAmount = 0;
    }

    async handleRefreshCares() {
        if (this.controlsDisabled) {
            return;
        }

        this.isCaresPanelLocked = true;

        try {
            await this.refreshCaresData();
            this.showToast('Refreshed', 'Cares Center data refreshed.', 'success');
        } finally {
            this.isCaresPanelLocked = false;
        }
    }

    async handleSwitchContactCares(event) {
        if (this.contactSwitchDisabled) {
            return;
        }

        const contactId = event.currentTarget.dataset.id;
        const contact = this.caresScannedContacts.find(item => item.Contact_ID__c === contactId);

        if (!contact) {
            return;
        }

        this.activeContactId = contact.Contact_ID__c;
        this.activeContactName = contact.Contact_Name__c;
        this.resetTransactionState();

        this.dispatchEvent(new CustomEvent('contactchange', {
            detail: {
                contactId: this.activeContactId,
                contactName: this.activeContactName
            }
        }));
    }

    async handleCaresCenterDeleteScan() {
        if (this.controlsDisabled) {
            return;
        }

        this.isCaresPanelLocked = true;

        try {
            await this.deleteCurrentScannedContact(true);
            await this.refreshCaresData();
            this.showToast('Removed', 'Contact removed from Cares Center list.', 'success');
        } catch (error) {
            this.showToast('Delete Failed', `Could not remove contact from the scanned list: ${this.reduceError(error)}`, 'error');
        } finally {
            this.isCaresPanelLocked = false;
        }
    }

    async deleteCurrentScannedContact(showErrorIfMissing) {
        await this.deleteScannedContactForContact(this.activeContactId, showErrorIfMissing);
    }

    async deleteScannedContactForContact(contactId, showErrorIfMissing) {
        if (!contactId) {
            if (showErrorIfMissing) {
                throw new Error('No Cares Center contact is currently selected.');
            }
            return;
        }

        await deleteScannedContact({
            contactId,
            eventType: CARES_CENTER_EVENT_TYPE
        });
    }

    async refreshCaresData() {
        const refreshes = [];

        if (this.caresCenterDateResult) refreshes.push(refreshApex(this.caresCenterDateResult));
        if (this.totalNumberInHouseholdResult) refreshes.push(refreshApex(this.totalNumberInHouseholdResult));
        if (this.numberKidsResult) refreshes.push(refreshApex(this.numberKidsResult));
        if (this.caresCardBalanceResult) refreshes.push(refreshApex(this.caresCardBalanceResult));
        if (this.laundryDetergentResult) refreshes.push(refreshApex(this.laundryDetergentResult));
        if (this.paperTowelResult) refreshes.push(refreshApex(this.paperTowelResult));
        if (this.toiletPaperResult) refreshes.push(refreshApex(this.toiletPaperResult));
        if (this.wiredScannedContactsCaresResult) refreshes.push(refreshApex(this.wiredScannedContactsCaresResult));
        if (this.wiredCaresAppointmentEndTimesResult) refreshes.push(refreshApex(this.wiredCaresAppointmentEndTimesResult));

        const counter = this.template.querySelector('c-scanner-checkout-counters');
        if (counter) refreshes.push(counter.refreshCounts());

        await Promise.all(refreshes);
    }

    @api
    async refreshScannedContactList() {
        try {
            const refreshes = [];
            if (this.wiredScannedContactsCaresResult) {
                refreshes.push(refreshApex(this.wiredScannedContactsCaresResult));
            }
            if (this.wiredCaresAppointmentEndTimesResult) {
                refreshes.push(refreshApex(this.wiredCaresAppointmentEndTimesResult));
            }
            await Promise.all(refreshes);
        } catch (error) {
            console.error('Error refreshing Cares scanned contact list:', error);
        }
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }

    reduceError(error) {
        if (Array.isArray(error?.body)) {
            return error.body.map(e => e.message).join(', ');
        }

        return error?.body?.message || error?.message || JSON.stringify(error);
    }
}