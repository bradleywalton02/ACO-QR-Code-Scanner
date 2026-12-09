import { LightningElement, api } from 'lwc';

export default class LearningAcademyPanel extends LightningElement {
    currentSeminarType;
    currentSeminarName;

    @api checkedIn = false;

    get seminarOptions() {
        return [
            { label: 'Education Workshop', value: 'Education Workshop' },
            { label: 'Employment Workshop', value: 'Employment Workshop' },
            { label: 'Financial Workshop', value: 'Financial Workshop' },
            { label: 'Wellness Workshop', value: 'Wellness Workshop' },
            { label: 'Youth Summer Series', value: 'Youth Summer Series' }
        ];
    }

    @api
    get seminarType() {
        return this.currentSeminarType;
    }
    set seminarType(value) {
        this.currentSeminarType = value;
    }

    @api
    get seminarName() {
        return this.currentSeminarName;
    }
    set seminarName(value) {
        this.currentSeminarName = value;
    }

    handleSeminarChange(event) {
        this.currentSeminarType = event.detail.value;
        this.dispatchSeminarChange();
    }

    handleSeminarName(event) {
        this.currentSeminarName = event.detail.value;
        this.dispatchSeminarChange();
    }

    @api
    async refreshCheckoutCounts() {
        const counter = this.template.querySelector('c-scanner-checkout-counters');
        if (counter) {
            await counter.refreshCounts();
        }
    }

    dispatchSeminarChange() {
        this.dispatchEvent(new CustomEvent('seminarchange', {
            detail: {
                seminarType: this.currentSeminarType,
                seminarName: this.currentSeminarName
            }
        }));
    }
}