import { LightningElement, api } from 'lwc';

export default class LearningAcademyPanel extends LightningElement {
    currentSeminarType;
    currentSeminarName;

    @api checkedIn = false;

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

    dispatchSeminarChange() {
        this.dispatchEvent(new CustomEvent('seminarchange', {
            detail: {
                seminarType: this.currentSeminarType,
                seminarName: this.currentSeminarName
            }
        }));
    }
}