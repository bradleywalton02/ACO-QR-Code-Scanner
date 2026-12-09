public class scannerAppointmentStatus {
    @AuraEnabled
    public Id appointmentId { get; set; }

    @AuraEnabled
    public String appointmentDateDisplay { get; set; }

    @AuraEnabled
    public String appointmentTimeDisplay { get; set; }

    @AuraEnabled
    public Boolean isOnTime { get; set; }

    @AuraEnabled
    public String reason { get; set; }

    @AuraEnabled
    public Boolean wasOverridden { get; set; }
}