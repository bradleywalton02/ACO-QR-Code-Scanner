public with sharing class createAssistance {
    private static final Id FOOD_SERVICE_RECORD_TYPE_ID = '012390000006CWdAAM';
    private static final Id FOOD_PANTRY_ASSISTANCE_RECORD_TYPE_ID = '01239000000EG3lAAG';
    private static final Id CARES_SERVICE_RECORD_TYPE_ID = '01239000000AmBwAAK';
    private static final Id CARES_VISIT_ASSISTANCE_RECORD_TYPE_ID = '012Nt000000plo5IAA';
    private static final Id NORTH_POLE_ASSISTANCE_RECORD_TYPE_ID = '012390000006CFBAA2';
    private static final Id SCHOOL_SUPPLIES_ASSISTANCE_RECORD_TYPE_ID = '012390000006CF1AAM';
    private static final Id SEMINAR_ASSISTANCE_RECORD_TYPE_ID = '0124z000000xUd0AAE';
    private static final Id CARES_ACCOUNT_RECORD_TYPE_ID = '0124z000000xUcgAAE';
    private static final Id CARES_AMOUNT_SPENT_TRACKER_CONTACT_ID = '003Nt00000DrKHKIA3';

    // ---------------------------------------------------------------------
    // Small helper methods
    // ---------------------------------------------------------------------
    private static void requireContactId(Id contactId) {
        if (contactId == null) {
            throw new AuraHandledException('No contact was selected or scanned. Please scan a valid QR code first.');
        }
    }

    private static void requireRecordTypeId(Id recordTypeId) {
        if (recordTypeId == null) {
            throw new AuraHandledException('Missing Record Type Id. Please contact your Salesforce administrator.');
        }
    }

    private static String safeMessage(Exception e) {
        return e == null ? 'Unknown error' : e.getMessage();
    }

    private static Contact getContactOrThrow(Id contactId) {
        requireContactId(contactId);
        List<Contact> contacts = [
            SELECT Id, Name
            FROM Contact
            WHERE Id = :contactId
            LIMIT 1
        ];

        if (contacts.isEmpty()) {
            throw new AuraHandledException('No Contact was found for the scanned QR code.');
        }

        return contacts[0];
    }

    private static c4g_Client_Service__c getLatestClientServiceOrThrow(Id contactId, Id serviceRecordTypeId, String serviceName) {
        requireContactId(contactId);
        requireRecordTypeId(serviceRecordTypeId);

        List<c4g_Client_Service__c> services = [
            SELECT Id, c4g_Case__c
            FROM c4g_Client_Service__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :serviceRecordTypeId
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (services.isEmpty()) {
            throw new AuraHandledException('No ' + serviceName + ' Client Service record was found for this contact. Please create the Client Service first, then try again.');
        }

        return services[0];
    }

    private static c4g_Client_Assistance__c getLatestAssistanceOrThrow(Id contactId, Id assistanceRecordTypeId, String assistanceName) {
        requireContactId(contactId);
        requireRecordTypeId(assistanceRecordTypeId);

        List<c4g_Client_Assistance__c> assistanceRecords = [
            SELECT Id, Scanner_Checkout_Date_Time__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :assistanceRecordTypeId
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];

        if (assistanceRecords.isEmpty()) {
            throw new AuraHandledException('No ' + assistanceName + ' Assistance record was found for this contact.');
        }

        return assistanceRecords[0];
    }

    private static Boolean isScheduleAvailableForWeekday(
        Campaign_Appointment_Schedule__c schedule,
        String weekday
    ) {
        if (schedule == null || String.isBlank(weekday)) {
            return false;
        }

        switch on weekday {
            when 'Sunday' {
                return schedule.Available_Sunday__c;
            }
            when 'Monday' {
                return schedule.Available_Monday__c;
            }
            when 'Tuesday' {
                return schedule.Available_Tuesday__c;
            }
            when 'Wednesday' {
                return schedule.Available_Wednesday__c;
            }
            when 'Thursday' {
                return schedule.Available_Thursday__c;
            }
            when 'Friday' {
                return schedule.Available_Friday__c;
            }
            when 'Saturday' {
                return schedule.Available_Saturday__c;
            }
            when else {
                return false;
            }
        }
    }

    private static Time addMinutesToTime(Time sourceTime, Integer minutesToAdd) {
        if (sourceTime == null) {
            return null;
        }

        return sourceTime.addMinutes(minutesToAdd);
    }

    private static String formatAppointmentDate(Date appointmentDate) {
        if (appointmentDate == null) {
            return null;
        }

        return String.valueOf(appointmentDate.month()) + '/' +
            String.valueOf(appointmentDate.day()) + '/' +
            String.valueOf(appointmentDate.year());
    }

    private static String formatAppointmentTime(Time appointmentTime) {
        if (appointmentTime == null) {
            return null;
        }

        Integer hour24 = appointmentTime.hour();
        Integer hour12 = hour24;
        if (hour12 == 0) {
            hour12 = 12;
        } else if (hour12 > 12) {
            hour12 = hour12 - 12;
        }

        String minuteText = appointmentTime.minute() < 10
            ? '0' + String.valueOf(appointmentTime.minute())
            : String.valueOf(appointmentTime.minute());

        return String.valueOf(hour12) + ':' + minuteText + (hour24 >= 12 ? ' PM' : ' AM');
    }

    private static Id getCheckoutRecordTypeId(String serviceName) {
        if (serviceName == 'Food Pantry') return FOOD_PANTRY_ASSISTANCE_RECORD_TYPE_ID;
        if (serviceName == 'Cares Center') return CARES_VISIT_ASSISTANCE_RECORD_TYPE_ID;
        if (serviceName == 'School Supplies') return SCHOOL_SUPPLIES_ASSISTANCE_RECORD_TYPE_ID;
        if (serviceName == 'North Pole') return NORTH_POLE_ASSISTANCE_RECORD_TYPE_ID;
        if (serviceName == 'Learning Academy') return SEMINAR_ASSISTANCE_RECORD_TYPE_ID;
        return null;
    }

    private static Time resolveCurrentAppointmentSlotTime(String location) {
        if (String.isBlank(location)) return null;

        String campaignName = location + ' Scheduling';
        List<Campaign> campaigns = [
            SELECT Id
            FROM Campaign
            WHERE Name = :campaignName
            AND Is_Location__c = true
            LIMIT 1
        ];

        if (campaigns.isEmpty()) return null;

        String weekday = System.now().format('EEEE');
        List<Campaign_Appointment_Schedule__c> schedules = [
            SELECT
                Id,
                Priority__c,
                Available_Sunday__c,
                Available_Monday__c,
                Available_Tuesday__c,
                Available_Wednesday__c,
                Available_Thursday__c,
                Available_Friday__c,
                Available_Saturday__c
            FROM Campaign_Appointment_Schedule__c
            WHERE Campaign__c = :campaigns[0].Id
            AND Is_Active__c = true
            ORDER BY Priority__c DESC NULLS LAST, CreatedDate DESC
        ];

        Campaign_Appointment_Schedule__c scheduleForToday;
        for (Campaign_Appointment_Schedule__c schedule : schedules) {
            if (isScheduleAvailableForWeekday(schedule, weekday)) {
                scheduleForToday = schedule;
                break;
            }
        }

        if (scheduleForToday == null) return null;

        Datetime nowValue = System.now();
        Time currentTime = Time.newInstance(
            nowValue.hour(),
            nowValue.minute(),
            nowValue.second(),
            nowValue.millisecond()
        );
        Date today = Date.today();

        List<Campaign_Appointment_Schedule_Slot__c> slots = [
            SELECT Id, Time__c, Appointment_Date__c, Is_Active__c, CreatedDate
            FROM Campaign_Appointment_Schedule_Slot__c
            WHERE Campaign_Appointment_Schedule__c = :scheduleForToday.Id
            AND (Appointment_Date__c = :today OR Appointment_Date__c = null)
            AND Time__c <= :currentTime
            ORDER BY Time__c DESC, Appointment_Date__c DESC NULLS LAST, CreatedDate DESC
        ];

        Set<Time> resolvedTimes = new Set<Time>();
        for (Campaign_Appointment_Schedule_Slot__c slot : slots) {
            if (slot.Time__c == null || resolvedTimes.contains(slot.Time__c)) continue;
            resolvedTimes.add(slot.Time__c);
            if (slot.Is_Active__c) return slot.Time__c;
        }

        return null;
    }

    private static scannerAppointmentStatus buildScannerAppointmentStatus(
        Campaign_Member_Appointment__c appointment,
        Boolean forceAllowed
    ) {
        scannerAppointmentStatus result = new scannerAppointmentStatus();
        result.isOnTime = false;

        if (appointment == null) {
            result.reason = 'No accepted appointment found for this month.';
            return result;
        }

        result.appointmentId = appointment.Id;
        result.appointmentDateDisplay = formatAppointmentDate(appointment.Selected_Date__c);
        result.appointmentTimeDisplay = formatAppointmentTime(appointment.Selected_Time__c);

        if (forceAllowed) {
            result.isOnTime = true;
            return result;
        }

        if (appointment.Selected_Date__c == null || appointment.Selected_Time__c == null) {
            result.reason = 'The accepted appointment is missing a date or time.';
            return result;
        }

        Date today = Date.today();

        if (appointment.Selected_Date__c < today) {
            result.reason = 'This appointment has already passed.';
            return result;
        }

        if (appointment.Selected_Date__c > today) {
            result.reason = 'This appointment is later this month.';
            return result;
        }

        Datetime appointmentDateTime = Datetime.newInstance(
            appointment.Selected_Date__c,
            appointment.Selected_Time__c
        );
        Datetime nowValue = System.now();
        Datetime earliestArrival = appointmentDateTime.addMinutes(-20);
        Datetime latestArrival = appointmentDateTime.addMinutes(10);

        if (nowValue < earliestArrival) {
            result.reason = 'Client is more than 20 minutes early.';
            return result;
        }

        if (nowValue > latestArrival) {
            result.reason = 'Client is more than 10 minutes late.';
            return result;
        }

        result.isOnTime = true;
        result.reason = 'Client is within the appointment arrival window.';
        return result;
    }

    // ---------------------------------------------------------------------
    // Read-only methods used by @wire in the LWC
    // ---------------------------------------------------------------------
    @AuraEnabled
    public static String scannerPing() {
        return 'pong';
    }

    @AuraEnabled
    public static scannerAppointmentStatus getCurrentMonthAppointmentStatus(Id contactId, String location) {
        requireContactId(contactId);

        if (String.isBlank(location)) {
            throw new AuraHandledException('Appointment location is required.');
        }

        Date today = Date.today();
        Date appointmentMonth = Date.newInstance(today.year(), today.month(), 1);

        List<Campaign_Member_Appointment__c> appointments = [
            SELECT Id, Selected_Date__c, Selected_Time__c
            FROM Campaign_Member_Appointment__c
            WHERE Contact__c = :contactId
            AND Appointment_Month__c = :appointmentMonth
            AND Location__c = :location
            AND Status__c = 'Accepted'
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (appointments.isEmpty()) {
            scannerAppointmentStatus noAppointment = new scannerAppointmentStatus();
            noAppointment.isOnTime = false;
            noAppointment.reason = 'No accepted appointment found for this month.';
            return noAppointment;
        }

        return buildScannerAppointmentStatus(appointments[0], false);
    }

    @AuraEnabled
    public static scannerAppointmentStatus createOrUpdateWalkInAppointment(Id contactId, String location) {
        requireContactId(contactId);

        if (String.isBlank(location)) {
            throw new AuraHandledException('Appointment location is required.');
        }

        Date today = Date.today();
        Date appointmentMonth = Date.newInstance(today.year(), today.month(), 1);
        String campaignName = location + ' Scheduling';

        // Staff overrides always ensure the Contact belongs to the current
        // scheduling Campaign for the selected location.
        List<Campaign> campaigns = [
            SELECT Id
            FROM Campaign
            WHERE Name = :campaignName
            AND Is_Location__c = true
            LIMIT 1
        ];

        if (campaigns.isEmpty()) {
            throw new AuraHandledException('No scheduling Campaign was found for ' + location + '.');
        }

        Id schedulingCampaignId = campaigns[0].Id;

        List<CampaignMember> campaignMembers = [
            SELECT Id
            FROM CampaignMember
            WHERE CampaignId = :schedulingCampaignId
            AND ContactId = :contactId
            LIMIT 1
        ];

        if (campaignMembers.isEmpty()) {
            insert new CampaignMember(
                CampaignId = schedulingCampaignId,
                ContactId = contactId
            );
        }

        // First look for an Accepted CMA for this location/month. If it is in
        // the past or less than one hour from now, the override only admits the
        // client and leaves the appointment untouched. If it is at least one
        // hour in the future, reuse that Accepted CMA and move its date/time to
        // today's walk-in slot.
        List<Campaign_Member_Appointment__c> acceptedAppointments = [
            SELECT Id, Campaign__c, Status__c, Selected_Date__c, Selected_Time__c,
                   End_Time__c, Reminder_Sent__c
            FROM Campaign_Member_Appointment__c
            WHERE Contact__c = :contactId
            AND Appointment_Month__c = :appointmentMonth
            AND Location__c = :location
            AND Status__c = 'Accepted'
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        Campaign_Member_Appointment__c appointmentToUse;
        Id campaignId;
        Boolean updatingAccepted = false;
        Boolean updatingNonAccepted = false;

        if (!acceptedAppointments.isEmpty()) {
            Campaign_Member_Appointment__c acceptedAppointment = acceptedAppointments[0];
            Boolean moveAcceptedAppointment = false;

            if (acceptedAppointment.Selected_Date__c != null && acceptedAppointment.Selected_Time__c != null) {
                Datetime acceptedDateTime = Datetime.newInstance(
                    acceptedAppointment.Selected_Date__c,
                    acceptedAppointment.Selected_Time__c
                );
                moveAcceptedAppointment = acceptedDateTime >= System.now().addHours(1);
            }

            if (!moveAcceptedAppointment) {
                scannerAppointmentStatus acceptedResult = buildScannerAppointmentStatus(acceptedAppointment, true);
                acceptedResult.wasOverridden = true;
                acceptedResult.reason = 'Staff override approved.';
                return acceptedResult;
            }

            appointmentToUse = acceptedAppointment;
            campaignId = acceptedAppointment.Campaign__c;
            updatingAccepted = true;
        } else {
            // No Accepted CMA exists. Reuse the newest CMA for this
            // location/month whose status is not Accepted. Only create a new
            // CMA when no CMA exists at all.
            List<Campaign_Member_Appointment__c> nonAcceptedAppointments = [
                SELECT Id, Campaign__c, Status__c, Selected_Date__c, Selected_Time__c,
                       End_Time__c, Reminder_Sent__c
                FROM Campaign_Member_Appointment__c
                WHERE Contact__c = :contactId
                AND Appointment_Month__c = :appointmentMonth
                AND Location__c = :location
                AND (Status__c != 'Accepted' OR Status__c = null)
                ORDER BY CreatedDate DESC
                LIMIT 1
            ];

            if (!nonAcceptedAppointments.isEmpty()) {
                appointmentToUse = nonAcceptedAppointments[0];
                campaignId = appointmentToUse.Campaign__c;
                updatingNonAccepted = true;
            } else {
                campaignId = schedulingCampaignId;
            }
        }

        String weekday = System.now().format('EEEE');

        List<Campaign_Appointment_Schedule__c> schedules = [
            SELECT
                Id,
                Priority__c,
                Available_Sunday__c,
                Available_Monday__c,
                Available_Tuesday__c,
                Available_Wednesday__c,
                Available_Thursday__c,
                Available_Friday__c,
                Available_Saturday__c
            FROM Campaign_Appointment_Schedule__c
            WHERE Campaign__c = :campaignId
            AND Is_Active__c = true
            ORDER BY Priority__c DESC NULLS LAST, CreatedDate DESC
        ];

        Campaign_Appointment_Schedule__c scheduleForToday;

        for (Campaign_Appointment_Schedule__c schedule : schedules) {
            if (isScheduleAvailableForWeekday(schedule, weekday)) {
                scheduleForToday = schedule;
                break;
            }
        }

        if (scheduleForToday == null) {
            throw new AuraHandledException('No active appointment schedule was found for ' + location + ' today.');
        }

        Datetime nowValue = System.now();
        Time currentTime = Time.newInstance(
            nowValue.hour(),
            nowValue.minute(),
            nowValue.second(),
            nowValue.millisecond()
        );

        List<Campaign_Appointment_Schedule_Slot__c> slots = [
            SELECT Id, Time__c, Appointment_Date__c, Is_Active__c, CreatedDate
            FROM Campaign_Appointment_Schedule_Slot__c
            WHERE Campaign_Appointment_Schedule__c = :scheduleForToday.Id
            AND (Appointment_Date__c = :today OR Appointment_Date__c = null)
            AND Time__c <= :currentTime
            ORDER BY Time__c DESC, Appointment_Date__c DESC NULLS LAST, CreatedDate DESC
        ];

        Time selectedTime;
        Set<Time> resolvedTimes = new Set<Time>();

        for (Campaign_Appointment_Schedule_Slot__c slot : slots) {
            if (slot.Time__c == null || resolvedTimes.contains(slot.Time__c)) {
                continue;
            }

            // A dated row for today sorts ahead of the generic null-date row at
            // the same time, so it acts as the override whether active or inactive.
            resolvedTimes.add(slot.Time__c);

            if (slot.Is_Active__c) {
                selectedTime = slot.Time__c;
                break;
            }
        }

        if (selectedTime == null) {
            throw new AuraHandledException(
                'There is no active appointment time slot at or before the current time for ' + location + '.'
            );
        }

        if (updatingAccepted) {
            // Keep Campaign__c and Status__c unchanged; only move the accepted
            // appointment to the walk-in date/time because it was at least one
            // hour in the future.
            appointmentToUse.Selected_Date__c = today;
            appointmentToUse.Selected_Time__c = selectedTime;
            appointmentToUse.End_Time__c = addMinutesToTime(selectedTime, 30);
            appointmentToUse.Reminder_Sent__c = true;
            update appointmentToUse;
        } else if (updatingNonAccepted) {
            // Campaign__c cannot be reparented on an existing CMA.
            appointmentToUse.Status__c = 'Accepted';
            appointmentToUse.Selected_Date__c = today;
            appointmentToUse.Selected_Time__c = selectedTime;
            appointmentToUse.End_Time__c = addMinutesToTime(selectedTime, 30);
            appointmentToUse.Reminder_Sent__c = true;
            update appointmentToUse;
        } else {
            appointmentToUse = new Campaign_Member_Appointment__c(
                Contact__c = contactId,
                Campaign__c = campaignId,
                Appointment_Month__c = appointmentMonth,
                Status__c = 'Accepted',
                Selected_Date__c = today,
                Selected_Time__c = selectedTime,
                End_Time__c = addMinutesToTime(selectedTime, 30),
                Reminder_Sent__c = true
            );
            insert appointmentToUse;
        }

        scannerAppointmentStatus result = buildScannerAppointmentStatus(appointmentToUse, true);
        result.wasOverridden = true;

        if (updatingAccepted) {
            result.reason = 'Staff override approved.';
        } else if (updatingNonAccepted) {
            result.reason = 'Staff override approved.';
        } else {
            result.reason = 'Staff override approved.';
        }

        return result;
    }

    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getScannerCheckoutCounts(String serviceName) {
        Map<String, Object> result = new Map<String, Object>{
            'slotCount' => 0,
            'dayCount' => 0,
            'slotLabel' => 'No active appointment slot'
        };

        Id recordTypeId = getCheckoutRecordTypeId(serviceName);
        if (recordTypeId == null) return result;

        Date today = Date.today();
        Datetime dayStart = Datetime.newInstance(today, Time.newInstance(0, 0, 0, 0));
        Datetime dayEnd = dayStart.addDays(1);

        List<c4g_Client_Assistance__c> todayCheckouts = [
            SELECT c4g_Client__c, Scanner_Checkout_Date_Time__c
            FROM c4g_Client_Assistance__c
            WHERE RecordTypeId = :recordTypeId
            AND Scanner_Checkout_Date_Time__c >= :dayStart
            AND Scanner_Checkout_Date_Time__c < :dayEnd
        ];

        Set<Id> dayContacts = new Set<Id>();
        for (c4g_Client_Assistance__c assistance : todayCheckouts) {
            if (assistance.c4g_Client__c != null) dayContacts.add(assistance.c4g_Client__c);
        }
        result.put('dayCount', dayContacts.size());

        Time slotTime = resolveCurrentAppointmentSlotTime(serviceName);
        if (slotTime == null) return result;

        Datetime slotStart = Datetime.newInstance(today, slotTime);
        Datetime slotEnd = slotStart.addMinutes(30);
        Datetime nowValue = System.now();

        // Do not keep showing the last slot as "current" after its 30-minute window ends.
        if (nowValue < slotStart || nowValue >= slotEnd) return result;

        Set<Id> slotContacts = new Set<Id>();
        for (c4g_Client_Assistance__c assistance : todayCheckouts) {
            if (
                assistance.c4g_Client__c != null &&
                assistance.Scanner_Checkout_Date_Time__c >= slotStart &&
                assistance.Scanner_Checkout_Date_Time__c < slotEnd
            ) {
                slotContacts.add(assistance.c4g_Client__c);
            }
        }

        result.put('slotCount', slotContacts.size());
        result.put('slotLabel', formatAppointmentTime(slotTime) + '–' + formatAppointmentTime(slotTime.addMinutes(30)));
        return result;
    }

    @AuraEnabled(cacheable=true)
    public static List<c4g_Client_Assistance__c> getLastAssistanceDate(Id contactId, Id recordTypeId) {
        if (contactId == null || recordTypeId == null) return new List<c4g_Client_Assistance__c>();

        return [
            SELECT Date_of_Assistance__c, Eligible_for_Food_Pantry_Shopping__c, No_Show__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Case> getNumberKidsForSummerFood(Id contactId) {
        if (contactId == null) return new List<Case>();

        return [
            SELECT Children_in_Your_Home_0_17__c
            FROM Case
            WHERE ContactId = :contactId
            ORDER BY Date_Created__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Case> getTotalNumberInHousehold(Id contactId) {
        if (contactId == null) return new List<Case>();

        return [
            SELECT Total_Number_in_Household__c
            FROM Case
            WHERE ContactId = :contactId
            ORDER BY Date_Created__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<c4g_Client_Assistance__c> getNumberKidsForNorthPole(Id contactId, Id recordTypeId) {
        if (contactId == null || recordTypeId == null) return new List<c4g_Client_Assistance__c>();

        return [
            SELECT of_Children_Receiving_Toys__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Holiday__c> getNorthPoleChildInfo(Id contactId, String campaignName) {
        if (contactId == null || String.isBlank(campaignName)) return new List<Holiday__c>();

        return [
            SELECT Child_Name__c, Child_Age__c, Gender__c
            FROM Holiday__c
            WHERE Contact__c = :contactId
            AND Campaign_Name__c = :campaignName
            ORDER BY Child_Age__c DESC
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<c4g_Client_Assistance__c> getNumberBackpacks(Id contactId, Id recordTypeId) {
        if (contactId == null || recordTypeId == null) return new List<c4g_Client_Assistance__c>();

        return [
            SELECT of_Children_Receiving_School_Supplies__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<SS_Child__c> getSchoolSuppliesChildInfo(Id contactId, String campaignName) {
        if (contactId == null || String.isBlank(campaignName)) return new List<SS_Child__c>();

        return [
            SELECT Child_Name__c, Child_Age__c, Child_Grade__c, Child_Gender__c
            FROM SS_Child__c
            WHERE Contact__c = :contactId
            AND Campaign_Name__c = :campaignName
            ORDER BY Child_Age__c DESC
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<c4g_Client_Assistance__c> getNoShowStatus(Id contactId, Id recordTypeId) {
        if (contactId == null || recordTypeId == null) return new List<c4g_Client_Assistance__c>();

        return [
            SELECT No_Show_Formula_for_Scanner__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Scanned_Contact__c> getScannedContacts(String eventType) {
        if (String.isBlank(eventType)) return new List<Scanned_Contact__c>();

        return [
            SELECT Id, Contact_ID__c, Contact_Name__c, Event_Type__c
            FROM Scanned_Contact__c
            WHERE Event_Type__c = :eventType
            ORDER BY CreatedDate DESC
        ];
    }


    @AuraEnabled(cacheable=true)
    public static Map<String, String> getScannedContactAppointmentEndTimes(String eventType) {
        Map<String, String> endTimesByContact = new Map<String, String>();

        if (String.isBlank(eventType)) {
            return endTimesByContact;
        }

        List<Scanned_Contact__c> scannedContacts = [
            SELECT Contact_ID__c
            FROM Scanned_Contact__c
            WHERE Event_Type__c = :eventType
        ];

        Set<Id> contactIds = new Set<Id>();
        for (Scanned_Contact__c scannedContact : scannedContacts) {
            if (scannedContact.Contact_ID__c != null) {
                contactIds.add((Id) String.valueOf(scannedContact.Contact_ID__c));
            }
        }

        if (contactIds.isEmpty()) {
            return endTimesByContact;
        }

        Date today = Date.today();
        Date appointmentMonth = Date.newInstance(today.year(), today.month(), 1);

        List<Campaign_Member_Appointment__c> appointments = [
            SELECT Contact__c, End_Time__c, Selected_Time__c, CreatedDate
            FROM Campaign_Member_Appointment__c
            WHERE Contact__c IN :contactIds
            AND Appointment_Month__c = :appointmentMonth
            AND Location__c = :eventType
            AND Status__c = 'Accepted'
            ORDER BY CreatedDate DESC
        ];

        for (Campaign_Member_Appointment__c appointment : appointments) {
            String contactKey = String.valueOf(appointment.Contact__c);

            // The query is newest-first, so keep the same appointment the scanner
            // would treat as the current Accepted CMA for this contact/location.
            if (endTimesByContact.containsKey(contactKey)) {
                continue;
            }

            Time endTime = appointment.End_Time__c;
            if (endTime == null && appointment.Selected_Time__c != null) {
                endTime = addMinutesToTime(appointment.Selected_Time__c, 30);
            }

            if (endTime != null) {
                endTimesByContact.put(contactKey, formatAppointmentTime(endTime));
            }
        }

        return endTimesByContact;
    }

    @AuraEnabled(cacheable=true)
    public static List<Cares_Center_Item__c> getLaundryDetergent(Id contactId) {
        return getLatestCaresItem(contactId, 'Laundry Detergent');
    }

    @AuraEnabled(cacheable=true)
    public static List<Cares_Center_Item__c> getPaperTowel(Id contactId) {
        return getLatestCaresItem(contactId, 'Paper Towel');
    }

    @AuraEnabled(cacheable=true)
    public static List<Cares_Center_Item__c> getToiletPaper(Id contactId) {
        return getLatestCaresItem(contactId, 'Toilet Paper');
    }

    private static List<Cares_Center_Item__c> getLatestCaresItem(Id contactId, String itemName) {
        if (contactId == null || String.isBlank(itemName)) return new List<Cares_Center_Item__c>();

        return [
            SELECT Id, Name, Date_Item_was_Received__c, Eligible_for_Item__c
            FROM Cares_Center_Item__c
            WHERE Contact__c = :contactId
            AND Name = :itemName
            ORDER BY Date_Item_was_Received__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<c4g_Client_Assistance__c> getCaresCardBalance(Id contactId) {
        if (contactId == null) return new List<c4g_Client_Assistance__c>();

        return [
            SELECT ACO_Cares_Card__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :CARES_ACCOUNT_RECORD_TYPE_ID
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=true)
    public static Boolean isContactSuspended(Id contactId, String location) {
        if (contactId == null || String.isBlank(location)) return false;

        Date last30Days = Date.today().addDays(-30);

        Integer suspensionCount = [
            SELECT COUNT()
            FROM Suspension__c
            WHERE Contact__c = :contactId
            AND Location__c = :location
            AND (
                (CreatedDate >= :last30Days AND Type__c != 'Warning' AND Reinstated__c = false)
                OR Type__c = 'Permanent'
                OR (Type__c = '30 Day - Age 64 and Below' AND Reinstated__c = false)
            )
        ];

        return suspensionCount > 0;
    }

    // ---------------------------------------------------------------------
    // Scanned Contact list methods
    // ---------------------------------------------------------------------
    @AuraEnabled
    public static void createScannedContact(Id contactId, String eventType) {
        if (contactId == null || String.isBlank(eventType)) {
            throw new AuraHandledException('Missing contact or event type for scanned contact.');
        }

        Contact c = getContactOrThrow(contactId);
        String uniqueKey = String.valueOf(contactId) + '-' + eventType;

        List<Scanned_Contact__c> existing = [
            SELECT Id
            FROM Scanned_Contact__c
            WHERE Unique_Key__c = :uniqueKey
            LIMIT 1
        ];

        if (!existing.isEmpty()) {
            return;
        }

        try {
            insert new Scanned_Contact__c(
                Contact_ID__c = contactId,
                Contact_Name__c = c.Name,
                Event_Type__c = eventType,
                Unique_Key__c = uniqueKey
            );
        } catch (DmlException e) {
            if (e.getDmlType(0) != StatusCode.DUPLICATE_VALUE) {
                throw new AuraHandledException('Could not add this contact to the scanned contact list: ' + safeMessage(e));
            }
        }
    }

    @AuraEnabled
    public static void deleteScannedContact(Id contactId, String eventType) {
        if (contactId == null || String.isBlank(eventType)) return;

        List<Scanned_Contact__c> matches = [
            SELECT Id
            FROM Scanned_Contact__c
            WHERE Contact_ID__c = :contactId
            AND Event_Type__c = :eventType
        ];

        if (!matches.isEmpty()) {
            delete matches;
        }
    }

    // ---------------------------------------------------------------------
    // Assistance creation/update methods
    // ---------------------------------------------------------------------
    @AuraEnabled
    public static c4g_Client_Assistance__c createFoodAssistance(Id contactId, Id recordTypeId, String typeOfAssistance, Integer pounds) {
        requireContactId(contactId);
        requireRecordTypeId(recordTypeId);

        if (String.isBlank(typeOfAssistance)) {
            throw new AuraHandledException('Type of assistance is required.');
        }
        if (pounds == null || pounds <= 0) {
            throw new AuraHandledException('Food Pantry pounds must be greater than zero.');
        }

        c4g_Client_Service__c service = getLatestClientServiceOrThrow(contactId, FOOD_SERVICE_RECORD_TYPE_ID, 'Food Pantry');

        c4g_Client_Assistance__c assistance = new c4g_Client_Assistance__c(
            c4g_Client__c = contactId,
            c4g_Client_Service__c = service.Id,
            Case__c = service.c4g_Case__c,
            RecordTypeId = recordTypeId,
            Type_of_Food_Assistance__c = typeOfAssistance,
            Date_of_Assistance__c = Date.today(),
            Food_Pantry_Pounds_of_Food_Distributed__c = pounds
        );

        if (recordTypeId == FOOD_PANTRY_ASSISTANCE_RECORD_TYPE_ID) {
            assistance.Scanner_Checkout_Date_Time__c = System.now();
        }

        insert assistance;
        return assistance;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c createCaresCenterAssistance(Id contactId, Id recordTypeId, Decimal amountSpent) {
        requireContactId(contactId);
        requireRecordTypeId(recordTypeId);

        Decimal safeAmount = amountSpent == null ? 0 : amountSpent;

        List<c4g_Client_Assistance__c> existingToday = [
            SELECT Id, ACO_Cares_Account_Amount_Spent__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            AND Date_of_Assistance__c = TODAY
            LIMIT 1
        ];

        if (!existingToday.isEmpty()) {
            c4g_Client_Assistance__c existingAssistance = existingToday[0];
            existingAssistance.ACO_Cares_Account_Amount_Spent__c = safeAmount;
            update existingAssistance;
            return existingAssistance;
        }

        c4g_Client_Service__c service = getLatestClientServiceOrThrow(contactId, CARES_SERVICE_RECORD_TYPE_ID, 'Cares Center');

        c4g_Client_Assistance__c assistance = new c4g_Client_Assistance__c(
            c4g_Client__c = contactId,
            c4g_Client_Service__c = service.Id,
            Case__c = service.c4g_Case__c,
            RecordTypeId = recordTypeId,
            ACO_Cares_Account_Amount_Spent__c = safeAmount,
            Date_of_Assistance__c = Date.today()
        );

        insert assistance;
        return assistance;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c completeCaresCenterAssistance(Id contactId, Id recordTypeId, Decimal amountSpent) {
        requireContactId(contactId);
        requireRecordTypeId(recordTypeId);

        Decimal safeAmount = amountSpent == null ? 0 : amountSpent;
        List<c4g_Client_Assistance__c> existingToday = [
            SELECT Id, ACO_Cares_Account_Amount_Spent__c, Scanner_Checkout_Date_Time__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :recordTypeId
            AND Date_of_Assistance__c = TODAY
            LIMIT 1
        ];

        if (existingToday.isEmpty()) {
            throw new AuraHandledException('No Cares Center visit was found for this contact today. Please scan the client again before checkout.');
        }

        c4g_Client_Assistance__c assistance = existingToday[0];
        assistance.ACO_Cares_Account_Amount_Spent__c = safeAmount;
        if (
            assistance.Scanner_Checkout_Date_Time__c == null ||
            assistance.Scanner_Checkout_Date_Time__c.date() != Date.today()
        ) {
            assistance.Scanner_Checkout_Date_Time__c = System.now();
        }
        update assistance;
        return assistance;
    }

    @AuraEnabled
    public static Cares_Center_Item__c createCaresCenterItem(Id contactId, String itemName) {
        requireContactId(contactId);
        if (String.isBlank(itemName)) {
            throw new AuraHandledException('Cares Center item name is required.');
        }

        c4g_Client_Assistance__c assistance = getLatestAssistanceOrThrow(contactId, CARES_VISIT_ASSISTANCE_RECORD_TYPE_ID, 'Cares Center Visit');

        Cares_Center_Item__c item = new Cares_Center_Item__c(
            Name = itemName,
            Date_Item_was_Received__c = Date.today(),
            Assistance__c = assistance.Id,
            Contact__c = contactId
        );

        insert item;
        return item;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c updateNorthPoleAssistance(Id contactId) {
        c4g_Client_Assistance__c assistance = getLatestAssistanceOrThrow(contactId, NORTH_POLE_ASSISTANCE_RECORD_TYPE_ID, 'Holiday Gift Distribution');
        assistance.Client_Picked_Up_Toys__c = true;
        if (
            assistance.Scanner_Checkout_Date_Time__c == null ||
            assistance.Scanner_Checkout_Date_Time__c.date() != Date.today()
        ) {
            assistance.Scanner_Checkout_Date_Time__c = System.now();
        }
        update assistance;
        return assistance;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c updateSchoolSuppliesAssistance(Id contactId) {
        c4g_Client_Assistance__c assistance = getLatestAssistanceOrThrow(contactId, SCHOOL_SUPPLIES_ASSISTANCE_RECORD_TYPE_ID, 'Back to School Distribution');
        assistance.Client_Picked_Up_School_Supplies__c = true;
        if (
            assistance.Scanner_Checkout_Date_Time__c == null ||
            assistance.Scanner_Checkout_Date_Time__c.date() != Date.today()
        ) {
            assistance.Scanner_Checkout_Date_Time__c = System.now();
        }
        update assistance;
        return assistance;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c updateSeminarAssistance(Id contactId, String typeOfSeminar, String seminarName) {
        requireContactId(contactId);

        List<c4g_Client_Assistance__c> records = [
            SELECT Id, Seminar__c, Seminar_Attended__c, Scanner_Checkout_Date_Time__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :SEMINAR_ASSISTANCE_RECORD_TYPE_ID
            AND Seminar_Attended__c = null
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];

        if (records.isEmpty()) {
            throw new AuraHandledException('No open Learning Academy/Seminar Assistance record was found for this contact.');
        }

        c4g_Client_Assistance__c assistance = records[0];
        assistance.Seminar__c = typeOfSeminar;
        assistance.Seminar_Attended__c = seminarName;
        if (
            assistance.Scanner_Checkout_Date_Time__c == null ||
            assistance.Scanner_Checkout_Date_Time__c.date() != Date.today()
        ) {
            assistance.Scanner_Checkout_Date_Time__c = System.now();
        }
        update assistance;
        return assistance;
    }

    @AuraEnabled
    public static c4g_Client_Assistance__c updateCaresCardBalance(Id contactId, Decimal amount) {
        requireContactId(contactId);
        Decimal safeAmount = amount == null ? 0 : amount;

        List<c4g_Client_Assistance__c> clientBalances = [
            SELECT Id, ACO_Cares_Card__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :contactId
            AND RecordTypeId = :CARES_ACCOUNT_RECORD_TYPE_ID
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];

        if (clientBalances.isEmpty()) {
            throw new AuraHandledException('No Cares Card balance record was found for this contact. Please create or verify the Cares Card balance before checkout.');
        }

        c4g_Client_Assistance__c clientBalance = clientBalances[0];
        Decimal currentClientBalance = clientBalance.ACO_Cares_Card__c == null ? 0 : clientBalance.ACO_Cares_Card__c;
        clientBalance.ACO_Cares_Card__c = currentClientBalance - safeAmount;

        List<c4g_Client_Assistance__c> houseBalances = [
            SELECT Id, ACO_Cares_Card__c
            FROM c4g_Client_Assistance__c
            WHERE c4g_Client__c = :CARES_AMOUNT_SPENT_TRACKER_CONTACT_ID
            AND RecordTypeId = :CARES_ACCOUNT_RECORD_TYPE_ID
            ORDER BY Date_of_Assistance__c DESC, CreatedDate DESC
            LIMIT 1
        ];

        List<c4g_Client_Assistance__c> recordsToUpdate = new List<c4g_Client_Assistance__c>{ clientBalance };

        // Original code updated this second record too. This refactor keeps that behavior
        // when the record exists, but it will no longer crash checkout if it is missing.
        if (!houseBalances.isEmpty()) {
            c4g_Client_Assistance__c houseBalance = houseBalances[0];
            Decimal currentHouseBalance = houseBalance.ACO_Cares_Card__c == null ? 0 : houseBalance.ACO_Cares_Card__c;
            houseBalance.ACO_Cares_Card__c = currentHouseBalance + safeAmount;
            recordsToUpdate.add(houseBalance);
        }

        update recordsToUpdate;
        return clientBalance;
    }
}