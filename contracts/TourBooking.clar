(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-TOUR-ID u101)
(define-constant ERR-INVALID-NAME u102)
(define-constant ERR-INVALID-PRICE u103)
(define-constant ERR-INVALID-SPOTS u104)
(define-constant ERR-INVALID-DESCRIPTION u105)
(define-constant ERR-INVALID-START-TIME u106)
(define-constant ERR-INVALID-END-TIME u107)
(define-constant ERR-INVALID-LOCATION u108)
(define-constant ERR-INVALID-STATUS u109)
(define-constant ERR-TOUR-NOT-FOUND u110)
(define-constant ERR-TOUR-ALREADY-EXISTS u111)
(define-constant ERR-NOT-AVAILABLE u112)
(define-constant ERR-ALREADY-BOOKED u113)
(define-constant ERR-INSUFFICIENT-FUNDS u114)
(define-constant ERR-INSUFFICIENT-SPOTS u115)
(define-constant ERR-TOUR_ENDED u116)
(define-constant ERR-CANCEL_NOT_ALLOWED u117)
(define-constant ERR-INVALID-CANCEL_FEE u118)
(define-constant ERR-UPDATE_NOT_ALLOWED u119)
(define-constant ERR-INVALID-UPDATE_PARAM u120)
(define-constant ERR-MAX_TOURS_EXCEEDED u121)
(define-constant ERR-INVALID_OPERATOR u122)
(define-constant ERR-INVALID_REFUND_RATE u123)
(define-constant ERR-INVALID_COMMISSION_RATE u124)
(define-constant ERR-AUTHORITY_NOT_VERIFIED u125)

(define-data-var next-tour-id uint u0)
(define-data-var max-tours uint u1000)
(define-data-var creation-fee uint u1000)
(define-data-var authority-contract (optional principal) none)
(define-data-var default-refund-rate uint u50)
(define-data-var default-commission-rate uint u10)

(define-map tours
  uint
  {
    name: (string-ascii 50),
    description: (string-utf8 200),
    price: uint,
    spots: uint,
    available-spots: uint,
    start-time: uint,
    end-time: uint,
    location: (string-ascii 100),
    operator: principal,
    status: bool,
    timestamp: uint
  }
)

(define-map tours-by-name
  (string-ascii 50)
  uint)

(define-map bookings
  {tour-id: uint, user: principal}
  {booking-time: uint, status: bool})

(define-map tour-updates
  uint
  {
    update-name: (string-ascii 50),
    update-price: uint,
    update-spots: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-tour (id uint))
  (map-get? tours id)
)

(define-read-only (get-tour-updates (id uint))
  (map-get? tour-updates id)
)

(define-read-only (get-booking (tour-id uint) (user principal))
  (map-get? bookings {tour-id: tour-id, user: user})
)

(define-read-only (is-tour-registered (name (string-ascii 50)))
  (is-some (map-get? tours-by-name name))
)

(define-private (validate-name (name (string-ascii 50)))
  (if (and (> (len name) u0) (<= (len name) u50))
      (ok true)
      (err ERR-INVALID-NAME))
)

(define-private (validate-description (desc (string-utf8 200)))
  (if (<= (len desc) u200)
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-price (price uint))
  (if (> price u0)
      (ok true)
      (err ERR-INVALID-PRICE))
)

(define-private (validate-spots (spots uint))
  (if (and (> spots u0) (<= spots u100))
      (ok true)
      (err ERR-INVALID-SPOTS))
)

(define-private (validate-start-time (start uint))
  (if (> start block-height)
      (ok true)
      (err ERR-INVALID-START-TIME))
)

(define-private (validate-end-time (end uint) (start uint))
  (if (> end start)
      (ok true)
      (err ERR-INVALID-END-TIME))
)

(define-private (validate-location (loc (string-ascii 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-operator (op principal))
  (if (not (is-eq op tx-sender))
      (ok true)
      (err ERR-INVALID_OPERATOR))
)

(define-private (validate-refund-rate (rate uint))
  (if (<= rate u100)
      (ok true)
      (err ERR-INVALID_REFUND_RATE))
)

(define-private (validate-commission-rate (rate uint))
  (if (<= rate u20)
      (ok true)
      (err ERR-INVALID_COMMISSION_RATE))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY_NOT_VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-tours (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID_UPDATE_PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY_NOT_VERIFIED))
    (var-set max-tours new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID_UPDATE_PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY_NOT_VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (set-default-refund-rate (new-rate uint))
  (begin
    (try! (validate-refund-rate new-rate))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY_NOT_VERIFIED))
    (var-set default-refund-rate new-rate)
    (ok true)
  )
)

(define-public (set-default-commission-rate (new-rate uint))
  (begin
    (try! (validate-commission-rate new-rate))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY_NOT_VERIFIED))
    (var-set default-commission-rate new-rate)
    (ok true)
  )
)

(define-public (list-tour
  (tour-id uint)
  (name (string-ascii 50))
  (description (string-utf8 200))
  (price uint)
  (spots uint)
  (start-time uint)
  (end-time uint)
  (location (string-ascii 100))
)
  (let (
        (next-id (var-get next-tour-id))
        (current-max (var-get max-tours))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX_TOURS_EXCEEDED))
    (try! (validate-name name))
    (try! (validate-description description))
    (try! (validate-price price))
    (try! (validate-spots spots))
    (try! (validate-start-time start-time))
    (try! (validate-end-time end-time start-time))
    (try! (validate-location location))
    (asserts! (is-none (map-get? tours-by-name name)) (err ERR-TOUR_ALREADY_EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY_NOT_VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set tours next-id
      {
        name: name,
        description: description,
        price: price,
        spots: spots,
        available-spots: spots,
        start-time: start-time,
        end-time: end-time,
        location: location,
        operator: tx-sender,
        status: true,
        timestamp: block-height
      }
    )
    (map-set tours-by-name name next-id)
    (var-set next-tour-id (+ next-id u1))
    (print { event: "tour-listed", id: next-id })
    (ok next-id)
  )
)

(define-public (book-tour (tour-id uint))
  (let* (
         (tour (unwrap! (map-get? tours tour-id) (err ERR_TOUR_NOT_FOUND)))
         (user tx-sender)
         (key {tour-id: tour-id, user: user})
         (price (get price tour))
         (available (get available-spots tour))
         (operator (get operator tour))
         (commission (* price (var-get default-commission-rate) (/ u100 u1)))
         (net-price (- price commission))
         (conservation-amount (* price u20 (/ u100 u1)))
         (token-reward (* price u10 (/ u1000 u1)))
        )
    (asserts! (get status tour) (err ERR_NOT-AVAILABLE))
    (asserts! (> available u0) (err ERR_INSUFFICIENT_SPOTS))
    (asserts! (not (unwrap! (map-get? bookings key) (err ERR_ALREADY-BOOKED))) (err ERR_ALREADY-BOOKED))
    (asserts! (>= (stx-get-balance tx-sender) price) (err ERR-INSUFFICIENT-FUNDS))
    (asserts! (< block-height (get start-time tour)) (err ERR_TOUR_ENDED))
    (try! (stx-transfer? net-price tx-sender operator))
    (try! (stx-transfer? commission tx-sender (unwrap! (var-get authority-contract) (err ERR_AUTHORITY_NOT_VERIFIED))))
    (try! (contract-call? .ConservationFund route-funds conservation-amount))
    (try! (contract-call? .GreenToken mint user token-reward))
    (map-set bookings key {booking-time: block-height, status: true})
    (map-set tours tour-id (merge tour {available-spots: (- available u1)}))
    (print { event: "tour-booked", id: tour-id, user: user })
    (ok true)
  )
)

(define-public (cancel-booking (tour-id uint))
  (let* (
         (tour (unwrap! (map-get? tours tour-id) (err ERR_TOUR_NOT_FOUND)))
         (user tx-sender)
         (key {tour-id: tour-id, user: user})
         (booking (unwrap! (map-get? bookings key) (err ERR_NOT_FOUND)))
         (price (get price tour))
         (refund-rate (var-get default-refund-rate))
         (refund-amount (* price refund-rate (/ u100 u1)))
         (operator (get operator tour))
         (available (get available-spots tour))
        )
    (asserts! (get status booking) (err ERR_CANCEL_NOT_ALLOWED))
    (asserts! (> (get start-time tour) (+ block-height u24)) (err ERR_CANCEL_NOT_ALLOWED))
    (try! (stx-transfer? refund-amount operator user))
    (map-set bookings key (merge booking {status: false}))
    (map-set tours tour-id (merge tour {available-spots: (+ available u1)}))
    (print { event: "booking-cancelled", id: tour-id, user: user })
    (ok true)
  )
)

(define-public (update-tour
  (tour-id uint)
  (update-name (string-ascii 50))
  (update-price uint)
  (update-spots uint)
)
  (let ((tour (map-get? tours tour-id)))
    (match tour
      t
        (begin
          (asserts! (is-eq (get operator t) tx-sender) (err ERR_NOT_AUTHORIZED))
          (asserts! (> (get start-time t) (+ block-height u48)) (err ERR_UPDATE_NOT_ALLOWED))
          (try! (validate-name update-name))
          (try! (validate-price update-price))
          (try! (validate-spots update-spots))
          (let ((existing (map-get? tours-by-name update-name)))
            (match existing
              existing-id
                (asserts! (is-eq existing-id tour-id) (err ERR_TOUR_ALREADY_EXISTS))
              (begin true)
            )
          )
          (let ((old-name (get name t)))
            (if (is-eq old-name update-name)
                (ok true)
                (begin
                  (map-delete tours-by-name old-name)
                  (map-set tours-by-name update-name tour-id)
                  (ok true)
                )
            )
          )
          (map-set tours tour-id
            (merge t
              {
                name: update-name,
                price: update-price,
                spots: update-spots,
                available-spots: update-spots,
                timestamp: block-height
              }
            )
          )
          (map-set tour-updates tour-id
            {
              update-name: update-name,
              update-price: update-price,
              update-spots: update-spots,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "tour-updated", id: tour-id })
          (ok true)
        )
      (err ERR_TOUR_NOT_FOUND)
    )
  )
)

(define-public (close-tour (tour-id uint))
  (let ((tour (map-get? tours tour-id)))
    (match tour
      t
        (begin
          (asserts! (is-eq (get operator t) tx-sender) (err ERR_NOT_AUTHORIZED))
          (asserts! (get status t) (err ERR_INVALID_STATUS))
          (map-set tours tour-id (merge t {status: false}))
          (print { event: "tour-closed", id: tour-id })
          (ok true)
        )
      (err ERR_TOUR_NOT_FOUND)
    )
  )
)

(define-public (get-tour-count)
  (ok (var-get next-tour-id))
)

(define-public (check-tour-existence (name (string-ascii 50)))
  (ok (is-tour-registered name))
)