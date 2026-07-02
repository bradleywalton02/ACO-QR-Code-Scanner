import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

import NUMBER_KIDS_NP_FIELD from '@salesforce/schema/c4g_Client_Assistance__c.of_Children_Receiving_Toys__c';
import CHILD_NAME_NP_FIELD from '@salesforce/schema/Holiday__c.Child_Name__c';
import CHILD_AGE_NP_FIELD from '@salesforce/schema/Holiday__c.Child_Age__c';
import CHILD_GENDER_NP_FIELD from '@salesforce/schema/Holiday__c.Gender__c';

import getNumberKidsForNorthPole from '@salesforce/apex/createAssistance.getNumberKidsForNorthPole';
import getNorthPoleChildInfo from '@salesforce/apex/createAssistance.getNorthPoleChildInfo';

const NORTH_POLE_RECORD_TYPE_ID = '012390000006CFBAA2';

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

    numberKidsNorthPoleColumns = [
        { label: '# Kids For North Pole', fieldName: NUMBER_KIDS_NP_FIELD.fieldApiName, type: 'text', resizable: false }
    ];

    northPoleChildInfoColumns = [
        { label: 'Name of Child', fieldName: CHILD_NAME_NP_FIELD.fieldApiName, type: 'text', resizable: false },
        { label: 'Age', fieldName: CHILD_AGE_NP_FIELD.fieldApiName, type: 'text', resizable: false },
        { label: 'Gender', fieldName: CHILD_GENDER_NP_FIELD.fieldApiName, type: 'text', resizable: false }
    ];

    @wire(getNumberKidsForNorthPole, { contactId: '$activeContactId', recordTypeId: NORTH_POLE_RECORD_TYPE_ID })
    numberKidsNorthPoleResult;

    @wire(getNorthPoleChildInfo, { contactId: '$activeContactId', campaignName: '$campaignName' })
    northPoleChildInfoResult;

    @api
    async refreshNorthPoleData() {
        const refreshes = [];

        if (this.numberKidsNorthPoleResult) refreshes.push(refreshApex(this.numberKidsNorthPoleResult));
        if (this.northPoleChildInfoResult) refreshes.push(refreshApex(this.northPoleChildInfoResult));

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