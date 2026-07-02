import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

import ASSISTANCE_DATE_FIELD from '@salesforce/schema/c4g_Client_Assistance__c.Date_of_Assistance__c';
import CHILD_NAME_SS_FIELD from '@salesforce/schema/SS_Child__C.Child_Name__c';
import CHILD_AGE_SS_FIELD from '@salesforce/schema/SS_Child__C.Child_Age__c';
import CHILD_GENDER_SS_FIELD from '@salesforce/schema/SS_Child__C.Child_Gender__c';
import CHILD_GRADE_SS_FIELD from '@salesforce/schema/SS_Child__C.Child_Grade__c';
import NUMBER_KIDS_SS_FIELD from '@salesforce/schema/c4g_Client_Assistance__c.of_Children_Receiving_School_Supplies__c';

import getLastAssistanceDate from '@salesforce/apex/createAssistance.getLastAssistanceDate';
import getSchoolSuppliesChildInfo from '@salesforce/apex/createAssistance.getSchoolSuppliesChildInfo';
import getNumberBackpacks from '@salesforce/apex/createAssistance.getNumberBackpacks';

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

    schoolSuppliesDateColumns = [
        { label: 'Last School Supplies Application', fieldName: ASSISTANCE_DATE_FIELD.fieldApiName, type: 'text', resizable: false }
    ];

    numberKidsSchoolSuppliesColumns = [
        { label: '# Kids For School Supplies', fieldName: NUMBER_KIDS_SS_FIELD.fieldApiName, type: 'text', resizable: false }
    ];

    schoolSuppliesChildInfoColumns = [
        { label: 'Name of Child', fieldName: CHILD_NAME_SS_FIELD.fieldApiName, type: 'text', resizable: false },
        { label: 'Age', fieldName: CHILD_AGE_SS_FIELD.fieldApiName, type: 'text', resizable: false },
        { label: 'Grade', fieldName: CHILD_GRADE_SS_FIELD.fieldApiName, type: 'text', resizable: false },
        { label: 'Gender', fieldName: CHILD_GENDER_SS_FIELD.fieldApiName, type: 'text', resizable: false }
    ];

    @wire(getLastAssistanceDate, { contactId: '$activeContactId', recordTypeId: SCHOOL_SUPPLIES_RECORD_TYPE_ID })
    schoolSuppliesDateResult;

    @wire(getNumberBackpacks, { contactId: '$activeContactId', recordTypeId: SCHOOL_SUPPLIES_RECORD_TYPE_ID })
    numberKidsSchoolSuppliesResult;

    @wire(getSchoolSuppliesChildInfo, { contactId: '$activeContactId', campaignName: '$campaignName' })
    schoolSuppliesChildInfoResult;

    @api
    async refreshSchoolSuppliesData() {
        const refreshes = [];

        if (this.schoolSuppliesDateResult) refreshes.push(refreshApex(this.schoolSuppliesDateResult));
        if (this.numberKidsSchoolSuppliesResult) refreshes.push(refreshApex(this.numberKidsSchoolSuppliesResult));
        if (this.schoolSuppliesChildInfoResult) refreshes.push(refreshApex(this.schoolSuppliesChildInfoResult));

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