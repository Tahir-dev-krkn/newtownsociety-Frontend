export default function PrivacyPolicy() {
  return (
    <div style={{
      minHeight: "100vh",
      padding: "40px 20px",
      background: "#0f172a",
      color: "white",
      lineHeight: "1.8"
    }}>

      <h1>Privacy Policy</h1>

      <p>
        NEW TOWN SOCIETY values your privacy and is committed to protecting your personal information.
      </p>

      <p>
        This maintenance portal is operated by <strong>MT Developers</strong>, the promoter
        of New Town Society. Maintenance payments made through this platform are collected
        by MT Developers.
      </p>

      <h2>Information We Collect</h2>
      <p>
        We may collect your name, flat number, phone number, email address, payment details and maintenance history.
      </p>

      <h2>How We Use Your Information</h2>
      <p>
        Your information is used for society maintenance management, payment tracking, complaint support and communication purposes.
      </p>

      <h2>Payment Security</h2>
      <p>
        All online payments are securely processed through Razorpay and are collected by MT Developers.
        We do not store your card or banking information.
      </p>

      <h2>Data Protection</h2>
      <p>
        We use secure technologies and authentication systems to protect user data.
      </p>

      <h2>Data Deletion</h2>
      <p>
        Residents can request deletion of their account and personal data from the data deletion page:
        {" "}
        <a href="/data-deletion" style={{ color: "#93c5fd" }}>
          Data Deletion Request
        </a>
        .
      </p>

      <h2>Contact Us</h2>
      <p>
        Email: ntsociety98@gmail.com
        <br />
        Phone: +91 8918768032
      </p>

    </div>
  );
}
