(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-BOOKING-ID u101)
(define-constant ERR-INVALID-ENTRY-TYPE u102)
(define-constant ERR-INVALID-AMOUNT u103)
(define-constant ERR-INVALID-RECIPIENT u104)
(define-constant ERR-ENTRY-ALREADY-EXISTS u105)
(define-constant ERR-LEDGER-NOT-FOUND u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u108)
(define-constant ERR-INVALID-METADATA u109)
(define-constant ERR-MAX-ENTRIES-EXCEEDED u110)
(define-constant ERR-INVALID-QUERY-PARAM u111)
(define-constant ERR-INVALID-UPDATE-PARAM u112)
(define-constant ERR-UPDATE-NOT-ALLOWED u113)
(define-constant ERR-INVALID-STATUS u114)
(define-constant ERR-INVALID-CATEGORY u115)
(define-constant ERR-INVALID-LOCATION u116)
(define-constant ERR-INVALID-CURRENCY u117)
(define-constant ERR-INVALID-HASH u118)
(define-constant ERR-INVALID-BATCH-SIZE u119)
(define-constant ERR-BATCH-FAILED u120)

(define-data-var next-entry-id uint u0)
(define-data-var max-entries uint u100000)
(define-data-var logging-fee uint u10)
(define-data-var authority-contract (optional principal) none)
(define-data-var owner principal tx-sender)
(define-data-var active-status bool true)

(define-map ledger
  uint
  {
    booking-id: uint,
    entry-type: (string-ascii 20),
    amount: uint,
    recipient: principal,
    timestamp: uint,
    hash: (buff 32),
    category: (string-ascii 20),
    location: (string-ascii 50),
    currency: (string-ascii 10),
    metadata: (string-utf8 200),
    status: bool
  }
)

(define-map entries-by-booking
  uint
  (list 50 uint))

(define-map entries-by-recipient
  principal
  (list 50 uint))

(define-map entry-updates
  uint
  {
    update-timestamp: uint,
    updater: principal,
    new-amount: uint,
    new-status: bool
  }
)

(define-read-only (get-entry (id uint))
  (map-get? ledger id)
)

(define-read-only (get-entry-updates (id uint))
  (map-get? entry-updates id)
)

(define-read-only (get-entries-for-booking (booking-id uint))
  (map-get? entries-by-booking booking-id)
)

(define-read-only (get-entries-for-recipient (recipient principal))
  (map-get? entries-by-recipient recipient)
)

(define-read-only (get-total-entries)
  (ok (var-get next-entry-id))
)

(define-private (validate-booking-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-BOOKING-ID))
)

(define-private (validate-entry-type (etype (string-ascii 20)))
  (if (and (> (len etype) u0) (<= (len etype) u20))
    (ok true)
    (err ERR-INVALID-ENTRY-TYPE))
)

(define-private (validate-amount (amt uint))
  (if (> amt u0)
    (ok true)
    (err ERR-INVALID-AMOUNT))
)

(define-private (validate-recipient (rec principal))
  (if (not (is-eq rec 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR-INVALID-RECIPIENT))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-category (cat (string-ascii 20)))
  (if (or (is-eq cat "tour") (is-eq cat "conservation") (is-eq cat "reward"))
    (ok true)
    (err ERR-INVALID-CATEGORY))
)

(define-private (validate-location (loc (string-ascii 50)))
  (if (and (> (len loc) u0) (<= (len loc) u50))
    (ok true)
    (err ERR-INVALID-LOCATION))
)

(define-private (validate-currency (cur (string-ascii 10)))
  (if (or (is-eq cur "STX") (is-eq cur "USD") (is-eq cur "BTC"))
    (ok true)
    (err ERR-INVALID-CURRENCY))
)

(define-private (validate-metadata (meta (string-utf8 200)))
  (if (<= (len meta) u200)
    (ok true)
    (err ERR-INVALID-METADATA))
)

(define-private (validate-hash (h (buff 32)))
  (if (is-eq (len h) u32)
    (ok true)
    (err ERR-INVALID-HASH))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-recipient contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-entries (new-max uint))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set max-entries new-max)
    (ok true)
  )
)

(define-public (set-logging-fee (new-fee uint))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set logging-fee new-fee)
    (ok true)
  )
)

(define-public (toggle-active-status)
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (var-set active-status (not (var-get active-status)))
    (ok (var-get active-status))
  )
)

(define-public (log-entry
  (booking-id uint)
  (entry-type (string-ascii 20))
  (amount uint)
  (recipient principal)
  (category (string-ascii 20))
  (location (string-ascii 50))
  (currency (string-ascii 10))
  (metadata (string-utf8 200))
  (entry-hash (buff 32))
)
  (let (
    (next-id (var-get next-entry-id))
    (current-max (var-get max-entries))
    (authority (var-get authority-contract))
    (current-entries-booking (default-to (list) (map-get? entries-by-booking booking-id)))
    (current-entries-recipient (default-to (list) (map-get? entries-by-recipient recipient)))
  )
    (asserts! (var-get active-status) (err ERR-INVALID-STATUS))
    (asserts! (< next-id current-max) (err ERR-MAX-ENTRIES-EXCEEDED))
    (try! (validate-booking-id booking-id))
    (try! (validate-entry-type entry-type))
    (try! (validate-amount amount))
    (try! (validate-recipient recipient))
    (try! (validate-category category))
    (try! (validate-location location))
    (try! (validate-currency currency))
    (try! (validate-metadata metadata))
    (try! (validate-hash entry-hash))
    (asserts! (is-some authority) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (stx-transfer? (var-get logging-fee) tx-sender (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
    (map-set ledger next-id
      {
        booking-id: booking-id,
        entry-type: entry-type,
        amount: amount,
        recipient: recipient,
        timestamp: block-height,
        hash: entry-hash,
        category: category,
        location: location,
        currency: currency,
        metadata: metadata,
        status: true
      }
    )
    (map-set entries-by-booking booking-id (unwrap-panic (as-max-len? (append current-entries-booking next-id) u50)))
    (map-set entries-by-recipient recipient (unwrap-panic (as-max-len? (append current-entries-recipient next-id) u50)))
    (var-set next-entry-id (+ next-id u1))
    (print { event: "entry-logged", id: next-id, booking-id: booking-id })
    (ok next-id)
  )
)

(define-public (update-entry
  (entry-id uint)
  (new-amount uint)
  (new-status bool)
)
  (let ((entry (map-get? ledger entry-id)))
    (match entry
      e
        (begin
          (asserts! (is-eq tx-sender (get recipient e)) (err ERR-NOT-AUTHORIZED))
          (try! (validate-amount new-amount))
          (map-set ledger entry-id
            (merge e
              {
                amount: new-amount,
                status: new-status,
                timestamp: block-height
              }
            )
          )
          (map-set entry-updates entry-id
            {
              update-timestamp: block-height,
              updater: tx-sender,
              new-amount: new-amount,
              new-status: new-status
            }
          )
          (print { event: "entry-updated", id: entry-id })
          (ok true)
        )
      (err ERR-LEDGER-NOT-FOUND)
    )
  )
)

(define-public (log-batch-entries
  (entries (list 10 {booking-id: uint, entry-type: (string-ascii 20), amount: uint, recipient: principal, category: (string-ascii 20), location: (string-ascii 50), currency: (string-ascii 10), metadata: (string-utf8 200), entry-hash: (buff 32)}))
)
  (let ((batch-size (len entries)))
    (asserts! (and (> batch-size u0) (<= batch-size u10)) (err ERR-INVALID-BATCH-SIZE))
    (fold log-batch-fold entries (ok u0))
  )
)

(define-private (log-batch-fold
  (entry {booking-id: uint, entry-type: (string-ascii 20), amount: uint, recipient: principal, category: (string-ascii 20), location: (string-ascii 50), currency: (string-ascii 10), metadata: (string-utf8 200), entry-hash: (buff 32)})
  (prev (response uint uint))
)
  (match prev
    count
      (match (log-entry (get booking-id entry) (get entry-type entry) (get amount entry) (get recipient entry) (get category entry) (get location entry) (get currency entry) (get metadata entry) (get entry-hash entry))
        success (+ count u1)
        error (err ERR-BATCH-FAILED)
      )
    error (err ERR-BATCH-FAILED)
  )
)

(define-read-only (query-total-amount-by-category (category (string-ascii 20)))
  (fold sum-amount-by-category (map-get? ledger (list)) (ok u0))
)

(define-private (sum-amount-by-category (id uint) (acc (response uint uint)))
  (match acc
    total
      (let ((entry (map-get? ledger id)))
        (match entry
          e
            (if (and (get status e) (is-eq (get category e) category))
              (ok (+ total (get amount e)))
              (ok total)
            )
          (ok total)
        )
      )
    error (err ERR-INVALID-QUERY-PARAM)
  )
)

(define-public (transfer-ownership (new-owner principal))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-recipient new-owner))
    (var-set owner new-owner)
    (ok true)
  )
)