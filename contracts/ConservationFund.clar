;; ConservationFund.clar
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-PROJECT-NOT-FOUND u101)
(define-constant ERR-PROJECT-INACTIVE u102)
(define-constant ERR-INVALID-AMOUNT u103)
(define-constant ERR-INSUFFICIENT-BALANCE u104)
(define-constant ERR-PROJECT-ALREADY-VERIFIED u105)
(define-constant ERR-PROJECT-NOT-VERIFIED u106)
(define-constant ERR-INSUFFICIENT-FUNDS u107)
(define-constant ERR-TRANSFER-FAILED u108)
(define-constant ERR-ORACLE-NOT-AUTHORIZED u109)
(define-constant ERR-IMPACT-ALREADY-REPORTED u110)
(define-constant ERR-IMPACT-NOT-REPORTED u111)
(define-constant ERR-MILESTONE-INVALID u112)
(define-constant ERR-IMPACT-REWARD-FAILED u113)
(define-constant ERR-OWNERSHIP-TRANSFER-FAILED u114)
(define-constant ERR-INVALID-RECIPIENT u115)
(define-constant ERR-FUND-LOCKED u116)
(define-constant ERR-LOCK-PERIOD-NOT-EXPIRED u117)
(define-constant ERR-MAX-PROJECTS-EXCEEDED u118)

(define-data-var contract-owner principal tx-sender)
(define-data-var next-project-id uint u0)
(define-data-var max-projects uint u500)
(define-data-var platform-fee-rate uint u50)
(define-data-var lock-period-blocks uint u1440)
(define-data-var oracle-principal principal tx-sender)
(define-data-var total-funds-routed uint u0)
(define-data-var total-impact-rewards uint u0)

(define-map projects
  uint
  {
    name: (string-utf8 120),
    description: (string-utf8 500),
    wallet: principal,
    verified: bool,
    active: bool,
    created-at: uint,
    creator: principal,
    target-amount: uint,
    received-amount: uint,
    impact-metrics: (list 10 (string-utf8 100)),
    region: (string-utf8 80),
    category: (string-utf8 60),
    locked-until: uint
  }
)

(define-map project-wallets principal uint)
(define-map project-impacts { project-id: uint, milestone: uint } { reported: bool, verified: bool, reward: uint, timestamp: uint })
(define-map fund-flows { tx-hash: (buff 32), project-id: uint } { amount: uint, fee: uint, timestamp: uint, sender: principal })
(define-map locked-funds { project-id: uint, unlock-height: uint } uint)

(define-read-only (get-project (project-id uint))
  (map-get? projects project-id)
)

(define-read-only (get-project-by-wallet (wallet principal))
  (map-get? project-wallets wallet)
)

(define-read-only (get-impact-status (project-id uint) (milestone uint))
  (map-get? project-impacts { project-id: project-id, milestone: milestone })
)

(define-read-only (get-fund-flow (tx-hash (buff 32)) (project-id uint))
  (map-get? fund-flows { tx-hash: tx-hash, project-id: project-id })
)

(define-read-only (get-total-routed) (ok (var-get total-funds-routed)))
(define-read-only (get-total-rewards) (ok (var-get total-impact-rewards)))
(define-read-only (get-contract-owner) (ok (var-get contract-owner)))
(define-read-only (get-oracle) (ok (var-get oracle-principal)))
(define-read-only (get-platform-fee-rate) (ok (var-get platform-fee-rate)))

(define-private (is-owner)
  (is-eq tx-sender (var-get contract-owner))
)

(define-private (is-oracle)
  (is-eq tx-sender (var-get oracle-principal))
)

(define-private (validate-amount (amount uint))
  (and (> amount u0) (<= amount (stx-get-balance tx-sender)))
)

(define-private (calculate-fee (amount uint))
  (/ (* amount (var-get platform-fee-rate)) u10000)
)

(define-private (calculate-net-amount (amount uint))
  (- amount (calculate-fee amount))
)

(define-public (create-project
    (name (string-utf8 120))
    (description (string-utf8 500))
    (wallet principal)
    (target-amount uint)
    (impact-metrics (list 10 (string-utf8 100)))
    (region (string-utf8 80))
    (category (string-utf8 60))
  )
  (let (
    (project-id (var-get next-project-id))
    (current-max (var-get max-projects))
  )
    (asserts! (< project-id current-max) (err ERR-MAX-PROJECTS-EXCEEDED))
    (asserts! (> (len name) u0) (err ERR-INVALID-RECIPIENT))
    (asserts! (not (is-eq wallet tx-sender)) (err ERR-INVALID-RECIPIENT))
    (asserts! (is-none (map-get? project-wallets wallet)) (err ERR-PROJECT-ALREADY-VERIFIED))
    (map-set projects project-id
      {
        name: name,
        description: description,
        wallet: wallet,
        verified: false,
        active: true,
        created-at: block-height,
        creator: tx-sender,
        target-amount: target-amount,
        received-amount: u0,
        impact-metrics: impact-metrics,
        region: region,
        category: category,
        locked-until: u0
      }
    )
    (map-set project-wallets wallet project-id)
    (var-set next-project-id (+ project-id u1))
    (ok project-id)
  )
)

(define-public (verify-project (project-id uint))
  (let ((project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND))))
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (get verified project)) (err ERR-PROJECT-ALREADY-VERIFIED))
    (map-set projects project-id (merge project { verified: true }))
    (ok true)
  )
)

(define-public (deactivate-project (project-id uint))
  (let ((project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND))))
    (asserts! (or (is-owner) (is-eq tx-sender (get creator project))) (err ERR-NOT-AUTHORIZED))
    (asserts! (get active project) (err ERR-PROJECT-INACTIVE))
    (map-set projects project-id (merge project { active: false }))
    (ok true)
  )
)

(define-public (route-funds (project-id uint) (amount uint) (tx-hash (buff 32)))
  (let (
    (project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND)))
    (net-amount (calculate-net-amount amount))
    (fee (calculate-fee amount))
  )
    (asserts! (get verified project) (err ERR-PROJECT-NOT-VERIFIED))
    (asserts! (get active project) (err ERR-PROJECT-INACTIVE))
    (asserts! (validate-amount amount) (err ERR-INSUFFICIENT-BALANCE))
    (try! (stx-transfer? net-amount tx-sender (get wallet project)))
    (map-set projects project-id
      (merge project { received-amount: (+ (get received-amount project) net-amount) })
    )
    (map-set fund-flows { tx-hash: tx-hash, project-id: project-id }
      { amount: amount, fee: fee, timestamp: block-height, sender: tx-sender }
    )
    (var-set total-funds-routed (+ (var-get total-funds-routed) net-amount))
    (ok { net: net-amount, fee: fee })
  )
)

(define-public (report-impact (project-id uint) (milestone uint) (proof (buff 256)))
  (let ((project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND))))
    (asserts! (is-oracle) (err ERR-ORACLE-NOT-AUTHORIZED))
    (asserts! (get verified project) (err ERR-PROJECT-NOT-VERIFIED))
    (asserts! (get active project) (err ERR-PROJECT-INACTIVE))
    (asserts! (is-none (map-get? project-impacts { project-id: project-id, milestone: milestone })) (err ERR-IMPACT-ALREADY-REPORTED))
    (map-set project-impacts { project-id: project-id, milestone: milestone }
      { reported: true, verified: false, reward: u0, timestamp: block-height }
    )
    (ok true)
  )
)

(define-public (verify-impact (project-id uint) (milestone uint) (reward-amount uint))
  (let (
    (impact (unwrap! (map-get? project-impacts { project-id: project-id, milestone: milestone }) (err ERR-IMPACT-NOT-REPORTED)))
    (project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND)))
  )
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (get reported impact) (err ERR-IMPACT-NOT-REPORTED))
    (asserts! (not (get verified impact)) (err ERR-IMPACT-ALREADY-REPORTED))
    (try! (stx-transfer? reward-amount (as-contract tx-sender) (get wallet project)))
    (map-set project-impacts { project-id: project-id, milestone: milestone }
      (merge impact { verified: true, reward: reward-amount, timestamp: block-height })
    )
    (var-set total-impact-rewards (+ (var-get total-impact-rewards) reward-amount))
    (ok true)
  )
)

(define-public (lock-project-funds (project-id uint) (amount uint) (lock-blocks uint))
  (let ((project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND))))
    (asserts! (or (is-owner) (is-eq tx-sender (get creator project))) (err ERR-NOT-AUTHORIZED))
    (asserts! (>= (stx-get-balance (as-contract tx-sender)) amount) (err ERR-INSUFFICIENT-FUNDS))
    (try! (as-contract (stx-transfer? amount tx-sender (as-contract tx-sender))))
    (map-set locked-funds { project-id: project-id, unlock-height: (+ block-height lock-blocks) } amount)
    (map-set projects project-id (merge project { locked-until: (+ block-height lock-blocks) }))
    (ok true)
  )
)

(define-public (unlock-project-funds (project-id uint))
  (let (
    (locked (unwrap! (map-get? locked-funds { project-id: project-id, unlock-height: block-height }) (err ERR-FUND-LOCKED)))
    (project (unwrap! (map-get? projects project-id) (err ERR-PROJECT-NOT-FOUND)))
  )
    (asserts! (>= block-height (get locked-until project)) (err ERR-LOCK-PERIOD-NOT-EXPIRED))
    (try! (as-contract (stx-transfer? locked (as-contract tx-sender) (get wallet project))))
    (map-delete locked-funds { project-id: project-id, unlock-height: (get locked-until project) })
    (map-set projects project-id (merge project { locked-until: u0 }))
    (ok locked)
  )
)

(define-public (transfer-ownership (new-owner principal))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-owner tx-sender)) (err ERR-INVALID-RECIPIENT))
    (var-set contract-owner new-owner)
    (ok true)
  )
)

(define-public (set-oracle (new-oracle principal))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (var-set oracle-principal new-oracle)
    (ok true)
  )
)

(define-public (set-platform-fee (new-rate uint))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= new-rate u1000) (err ERR-INVALID-AMOUNT))
    (var-set platform-fee-rate new-rate)
    (ok true)
  )
)

(define-public (set-lock-period (blocks uint))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (asserts! (> blocks u0) (err ERR-INVALID-AMOUNT))
    (var-set lock-period-blocks blocks)
    (ok true)
  )
)

(define-public (emergency-withdraw (amount uint) (recipient principal))
  (begin
    (asserts! (is-owner) (err ERR-NOT-AUTHORIZED))
    (try! (as-contract (stx-transfer? amount tx-sender recipient)))
    (ok true)
  )
)