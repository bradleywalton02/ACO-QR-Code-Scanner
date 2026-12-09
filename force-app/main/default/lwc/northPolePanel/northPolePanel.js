import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';


import getNorthPoleChildInfo from '@salesforce/apex/createAssistance.getNorthPoleChildInfo';


export default class NorthPolePanel extends LightningElement {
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

    @wire(getNorthPoleChildInfo, { contactId: '$activeContactId', campaignName: '$campaignName' })
    northPoleChildInfoResult;

    get northPoleChildren() {
        return [...(this.northPoleChildInfoResult?.data || [])].sort((a, b) =>
            (a.Child_Name__c || '').localeCompare(b.Child_Name__c || '', undefined, { sensitivity: 'base' })
        );
    }

    get hasNorthPoleChildren() {
        return this.northPoleChildren.length > 0;
    }

    get northPoleChildCount() {
        return this.northPoleChildren.length;
    }

    @api
    async refreshNorthPoleData() {
        const refreshes = [];

        if (this.northPoleChildInfoResult) refreshes.push(refreshApex(this.northPoleChildInfoResult));

        const counter = this.template.querySelector('c-scanner-checkout-counters');
        if (counter) refreshes.push(counter.refreshCounts());

        try {
            await Promise.all(refreshes);
        } catch (error) {
            this.showToast('North Pole Refresh Error', this.reduceError(error), 'error');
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