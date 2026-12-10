const zod = require('zod');
const emailSchema= zod.string().email();
const nameSchema= zod.string().min(2).max(50);
const specialCharPattern = /[!@#$%^&*(),.?":{}|<>]/;
// Create a custom Zod schema to validate if a string contains special characters
const passwordSchema = zod.string().min(5).max(50).refine(value => specialCharPattern.test(value));

const authmiddleware=(function (req,res,next){
   console.log("authenticating....");
   
   // Check if this is a sign-up request (has name field) or sign-in request (only email)
   const isSignUp = Object.prototype.hasOwnProperty.call(req.body, 'name');
   
   if (isSignUp) {
     // Sign-up validation: name, email, password
     const { name, email, password } = req.body;
     const nameResponse = nameSchema.safeParse(name);
     const emailResponse = emailSchema.safeParse(email);
     const passwordResponse = passwordSchema.safeParse(password);
     
     if (!nameResponse.success) {
       return res.status(400).send({ message: "Name must be between 2 and 50 characters." });
     }
     if (!emailResponse.success) {
       return res.status(400).send({ message: "Please enter a valid email address." });
     }
     if (!passwordResponse.success) {
       return res.status(400).send({ message: 'Password must be 5-50 characters with at least one special character (!@#$%^&*(),.?":{}|<>).' });
     }
     req.authMessage = "middleware validation successfull!!";
   } else {
     // Sign-in validation: email, password
     const { email, password } = req.body;
     const emailResponse = emailSchema.safeParse(email);
     const passwordResponse = passwordSchema.safeParse(password);
     
     if (!emailResponse.success) {
       return res.status(400).send({ message: "Please enter a valid email address." });
     }
     if (!passwordResponse.success) {
       return res.status(400).send({ message: 'Password must be 5-50 characters with at least one special character (!@#$%^&*(),.?":{}|<>).' });
     }
     req.authMessage = "middleware validation successfull!!";
   }

next();
})

module.exports= authmiddleware;
