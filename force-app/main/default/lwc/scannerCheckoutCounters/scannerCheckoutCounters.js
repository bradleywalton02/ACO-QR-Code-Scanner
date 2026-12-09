import { LightningElement, api, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import getScannerCheckoutCounts from '@salesforce/apex/createAssistance.getScannerCheckoutCounts';

export default class ScannerCheckoutCounters extends LightningElement {
    @api serviceName;
    countsResult;
    refreshInterval;

    connectedCallback() {
        this.refreshInterval = window.setInterval(() => {
            this.refreshCounts().catch(error => {
                console.error('Error refreshing scanner checkout counters:', error);
            });
        }, 60000);
    }

    disconnectedCallback() {
        if (this.refreshInterval) {
            window.clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }
    }

    @wire(getScannerCheckoutCounts, { serviceName: '$serviceName' })
    wiredCounts(result) {
        this.countsResult = result;
    }

    get slotCount() {
        return this.countsResult?.data?.slotCount ?? 0;
    }

    get dayCount() {
        return this.countsResult?.data?.dayCount ?? 0;
    }

    get slotLabel() {
        return this.countsResult?.data?.slotLabel || 'No active appointment slot';
    }

    @api
    async refreshCounts() {
        if (this.countsResult) {
            await refreshApex(this.countsResult);
        }
    }
}