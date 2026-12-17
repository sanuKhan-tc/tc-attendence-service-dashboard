DECLARE @EmployeeId nvarchar(30) = N'P1570';
DECLARE @AttendanceDate date = '20261204';
DECLARE @FirstIn datetime = '2026-12-04T08:16:00';
DECLARE @LastOut datetime = '2026-12-04T17:09:00';
DECLARE @DeviceMID numeric(5, 0) = 15; -- P1570's observed Dubai device

IF CONVERT(date, @FirstIn) <> @AttendanceDate
   OR CONVERT(date, @LastOut) <> @AttendanceDate
   OR @LastOut <= @FirstIn
    THROW 50001, 'Punch times must be on the attendance date, with last-out after first-in.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.Mx_UserMst WHERE UserID = @EmployeeId)
    THROW 50002, 'Employee ID was not found.', 1;

IF EXISTS (
    SELECT 1 FROM dbo.Mx_DATDTrn
    WHERE UserID = @EmployeeId
      AND PDate >= @AttendanceDate
      AND PDate < DATEADD(day, 1, @AttendanceDate)
)
    THROW 50003, 'An attendance row already exists for this employee and date.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    INSERT dbo.Mx_DATDTrn
        (UserID, PDate, Punch1, Punch1_AdjVal, P1MID,
         Punch2, P2MID, OutPunch, OutPunch_AdjVal, WorkTime, PDateUpdated)
    VALUES
        (@EmployeeId, @AttendanceDate, @FirstIn, @FirstIn, @DeviceMID,
         @LastOut, @DeviceMID, @LastOut, @LastOut,
         DATEDIFF(minute, @FirstIn, @LastOut), @LastOut);

    SELECT UserID, PDate, Punch1, Punch2, OutPunch, WorkTime, PDateUpdated
    FROM dbo.Mx_DATDTrn
    WHERE UserID = @EmployeeId
      AND PDate >= @AttendanceDate
      AND PDate < DATEADD(day, 1, @AttendanceDate);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;