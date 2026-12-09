import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';


import getLastAssistanceDate from '@salesforce/apex/createAssistance.getLastAssistanceDate';
import getSchoolSuppliesChildInfo from '@salesforce/apex/createAssistance.getSchoolSuppliesChildInfo';

const SCHOOL_SUPPLIES_RECORD_TYPE_ID = '012390000006CF1AAM';

export default class SchoolSuppliesPanel extends LightningElement {
    activeContactId;
    activeContactName;

    @api campaignName;
    @api checkedIn = false;

    @api
    get contactId() {
        return this.activeContactId;
    }
    set contactId(value) {
        this.activeContactId = value;
    }

    @api
    get contactName() {
        return this.activeContactName;
    }
    set contactName(value) {
        this.activeContactName = value;
    }

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: SCHOOL_SUPPLIES_RECORD_TYPE_ID })
    schoolSuppliesDateResult;

    @wire(getSchoolSuppliesChildInfo, { contactId: '$activeContactId', campaignName: '$campaignName' })
    schoolSuppliesChildInfoResult;

    get lastSchoolSuppliesDate() {
        return this.schoolSuppliesDateResult?.data?.[0]?.Date_of_Assistance__c || null;
    }

    get schoolSuppliesChildren() {
        return [...(this.schoolSuppliesChildInfoResult?.data || [])].sort((a, b) =>
            (a.Child_Name__c || '').localeCompare(b.Child_Name__c || '', undefined, { sensitivity: 'base' })
        );
    }

    get hasSchoolSuppliesChildren() {
        return this.schoolSuppliesChildren.length > 0;
    }

    get schoolSuppliesChildCount() {
        return this.schoolSuppliesChildren.length;
    }

    @api
    async refreshSchoolSuppliesData() {
        const refreshes = [];

        if (this.schoolSuppliesDateResult) refreshes.push(refreshApex(this.schoolSuppliesDateResult));
        if (this.schoolSuppliesChildInfoResult) refreshes.push(refreshApex(this.schoolSuppliesChildInfoResult));

        const counter = this.template.querySelector('c-scanner-checkout-counters');
        if (counter) refreshes.push(counter.refreshCounts());

        try {
            await Promise.all(refreshes);
        } catch (error) {
            this.showToast('School Supplies Refresh Error', this.reduceError(error), 'error');
        }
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